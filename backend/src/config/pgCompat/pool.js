/**
 * mysql2-compatible pool on top of node-postgres.
 *
 * Exposes the subset of the mysql2/promise API NEXORA uses:
 *   pool.query / pool.execute -> [rowsOrHeader, fields]
 *   pool.getConnection() -> { query, execute, beginTransaction, commit, rollback, release }
 * so repositories keep calling `const [rows] = await db.query("... ?", [x])` unchanged.
 */
"use strict";

const { Pool, types } = require("pg");
const { translate, bindParams } = require("./translate");

// int8 (COUNT(*), SUM of ints, bigint ids) -> JS number, like mysql2 did.
types.setTypeParser(20, (v) => { const n = Number(v); return Number.isSafeInteger(n) ? n : v; });

// ---- mysql-style errors ---------------------------------------------------------
const ERR_MAP = {
    "23505": ["ER_DUP_ENTRY", 1062],
    "23503": ["ER_NO_REFERENCED_ROW_2", 1452],
    "23502": ["ER_BAD_NULL_ERROR", 1048],
    "23514": ["ER_CHECK_CONSTRAINT_VIOLATED", 3819],
    "22001": ["ER_DATA_TOO_LONG", 1406],
    "22003": ["ER_WARN_DATA_OUT_OF_RANGE", 1264],
    "22P02": ["ER_TRUNCATED_WRONG_VALUE_FOR_FIELD", 1366],
    "40P01": ["ER_LOCK_DEADLOCK", 1213],
    "40001": ["ER_LOCK_DEADLOCK", 1213],
    "55P03": ["ER_LOCK_WAIT_TIMEOUT", 1205],
    "57014": ["ER_QUERY_TIMEOUT", 3024],
    "42703": ["ER_BAD_FIELD_ERROR", 1054],
    "42P01": ["ER_NO_SUCH_TABLE", 1146],
    "42601": ["ER_PARSE_ERROR", 1064],
    "08006": ["PROTOCOL_CONNECTION_LOST", -1],
    "57P01": ["PROTOCOL_CONNECTION_LOST", -1]
};
function mysqlifyError(err, sql) {
    if (!err || err.nxWrapped) return err;
    const mapped = ERR_MAP[err.code];
    err.pgCode = err.code;
    if (mapped) {
        err.code = mapped[0]; err.errno = mapped[1];
        err.sqlState = err.pgCode;
        if (err.pgCode === "23505") {
            const table = err.table || "";
            let key = String(err.constraint || "");
            key = key.startsWith(`${table}__`) ? key.slice(table.length + 2) : key.replace(/_pkey$/, "") === table ? "PRIMARY" : key.replace(new RegExp(`^${table}_`), "").replace(/_key$/, "");
            const val = (String(err.detail || "").match(/=\((.*)\)/) || [])[1] || "";
            err.sqlMessage = `Duplicate entry '${val}' for key '${table}.${key}'`;
            err.message = err.sqlMessage;
        } else if (err.pgCode === "23503") {
            if (/is still referenced/i.test(err.detail || "")) { err.code = "ER_ROW_IS_REFERENCED_2"; err.errno = 1451; }
            err.sqlMessage = err.message;
        } else err.sqlMessage = err.message;
    } else err.sqlMessage = err.message;
    err.sql = sql;
    err.nxWrapped = true;
    return err;
}

// ---- translation cache + table metadata ----------------------------------------
const translationCache = new Map();
function cachedTranslate(sql) {
    let t = translationCache.get(sql);
    if (!t) {
        t = translate(sql);
        if (translationCache.size > 3000) translationCache.clear();
        translationCache.set(sql, t);
    }
    return t;
}
const metaCache = new Map();
async function tableMeta(client, table) {
    if (metaCache.has(table)) return metaCache.get(table);
    const ident = await client.query(
        `SELECT a.attname FROM pg_attribute a WHERE a.attrelid = to_regclass($1) AND a.attidentity <> '' AND NOT a.attisdropped LIMIT 1`, [`public."${table}"`]);
    const uniq = await client.query(
        `SELECT i.indisprimary AS pk, array_agg(a.attname::text ORDER BY k.ord) AS cols
           FROM pg_index i
           JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS k(attnum, ord) ON true
           JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
          WHERE i.indrelid = to_regclass($1) AND i.indisunique AND i.indpred IS NULL AND i.indexprs IS NULL
          GROUP BY i.indexrelid, i.indisprimary ORDER BY i.indisprimary DESC, count(*)`, [`public."${table}"`]);
    const colRes = await client.query(`SELECT attname::text AS n, format_type(atttypid, atttypmod) AS t FROM pg_attribute WHERE attrelid = to_regclass($1) AND attnum > 0 AND NOT attisdropped`, [`public."${table}"`]);
    const meta = { types: new Map(colRes.rows.map((r) => [r.n, r.t])), identity: ident.rows[0] ? ident.rows[0].attname : null, uniques: uniq.rows.map((r) => ({ pk: r.pk, cols: r.cols })), columns: new Set(colRes.rows.map((r) => r.n)) };
    metaCache.set(table, meta);
    return meta;
}
function pickConflictTarget(table, cols, meta) {
    if (!cols) throw new Error(`ON DUPLICATE KEY UPDATE on "${table}" needs an explicit column list`);
    const cands = meta.uniques.filter((u) => u.cols.every((c) => cols.includes(c)));
    if (!cands.length) throw new Error(`ON DUPLICATE KEY UPDATE on "${table}": none of its unique keys is covered by the inserted columns (${cols.join(", ")})`);
    const nonPk = cands.filter((u) => !u.pk);
    const chosen = (nonPk.length ? nonPk : cands)[0];
    return `(${chosen.cols.map((c) => `"${c}"`).join(", ")})`;
}

// ---- executing one statement ----------------------------------------------------
async function run(client, state, sqlOrObj, params) {
    const sql = typeof sqlOrObj === "string" ? sqlOrObj : sqlOrObj.sql;
    const args = typeof sqlOrObj === "string" ? params || [] : sqlOrObj.values || params || [];
    const tr = cachedTranslate(sql);

    if (tr.lastInsertIdQuery) return [[{ [tr.alias]: state.lastInsertId || 0 }], []];
    if (tr.noop) return [[], []];

    let text = tr.text;
    let returningCol = null;
    if (tr.kind === "insert") {
        const ins = tr.insert;
        const meta = ins.table ? await tableMeta(client, ins.table) : { identity: null, uniques: [] };
        if (ins.onDuplicate) {
            text = text.replace("/*TARGET*/", pickConflictTarget(ins.table, ins.cols, meta));
            // bare column names in DO UPDATE are ambiguous with EXCLUDED in PostgreSQL: qualify them
            text = text.replace(/@@C:(\w+)@@/g, (_, c) => (meta.columns && meta.columns.has(c) ? `"${ins.table}"."${c}"` : c));
        }
        returningCol = ins.returningCol || meta.identity;
        // For upserts, (xmax = 0) tells inserted rows from updated ones, so affectedRows can follow
        // MySQL's convention (1 = inserted, 2 = existing row updated) that callers rely on.
        const cols = [returningCol ? `"${returningCol}"` : null, ins.onDuplicate ? "(xmax = 0) AS nx_inserted" : null].filter(Boolean);
        text = text.replace("/*RETURNING*/", cols.length ? ` RETURNING ${cols.join(", ")}` : "");
    }
    if (text.includes("@@T:")) {
        const table = tr.kind === "insert" ? tr.insert.table : tr.updateTable;
        const meta = table ? await tableMeta(client, table) : { types: new Map() };
        text = text.replace(/@@T:(\w+)@@/g, (_, c) => (meta.types && meta.types.get(c)) || "text");
    }
    const { text: finalText, values } = bindParams(text, args, tr.tsParams);

    if (process.env.DB_PG_LOG_SQL === "true") console.log("[pg]", state.inTxn ? "(txn)" : "", finalText.replace(/\s+/g, " ").slice(0, 160));
    const needsSavepoint = state.inTxn && state.savepoints && ["insert", "update", "delete"].includes(tr.kind);
    if (needsSavepoint) await client.query("SAVEPOINT nx_stmt");
    let res;
    try {
        res = await client.query({ text: finalText, values });
        if (needsSavepoint) await client.query("RELEASE SAVEPOINT nx_stmt");
    } catch (err) {
        if (needsSavepoint) { try { await client.query("ROLLBACK TO SAVEPOINT nx_stmt"); } catch (_) { /* connection is gone */ } }
        throw mysqlifyError(err, sql);
    }

    if (tr.kind === "insert" || tr.kind === "update" || tr.kind === "delete") {
        let insertId = 0;
        if (tr.kind === "insert" && returningCol && res.rows[0]) {
            const v = res.rows[0][returningCol];
            insertId = Number.isSafeInteger(Number(v)) ? Number(v) : v;
            if (insertId) state.lastInsertId = insertId;
        }
        let affected = res.rowCount || 0;
        if (tr.kind === "insert" && tr.insert.onDuplicate && res.rows[0] && "nx_inserted" in res.rows[0]) affected = res.rows[0].nx_inserted ? 1 : 2;
        const header = { fieldCount: 0, affectedRows: affected, insertId, info: "", serverStatus: 2, warningStatus: 0, changedRows: res.rowCount || 0 };
        return [header, undefined];
    }
    if (tr.kind === "begin" || tr.kind === "commit" || tr.kind === "rollback") {
        state.inTxn = tr.kind === "begin";
        return [{ fieldCount: 0, affectedRows: 0, insertId: 0, warningStatus: 0 }, undefined];
    }
    // No column in NEXORA's schema is boolean (flags are 0/1), so a boolean in a result comes from an
    // expression such as (a = b) AS flag. MySQL returned 1/0 for those; do the same.
    const boolCols = (res.fields || []).filter((f) => f.dataTypeID === 16).map((f) => f.name);
    if (boolCols.length) for (const row of res.rows) for (const c of boolCols) if (typeof row[c] === "boolean") row[c] = row[c] ? 1 : 0;
    return [res.rows || [], res.fields];
}

// ---- connection + pool wrappers --------------------------------------------------
class PgConnection {
    constructor(client, releaseFn, savepoints) {
        this._client = client; this._release = releaseFn;
        this._state = { inTxn: false, lastInsertId: 0, savepoints };
        this.threadId = client.processID;
    }
    query(sql, params) { return run(this._client, this._state, sql, params); }
    execute(sql, params) { return run(this._client, this._state, sql, params); }
    async beginTransaction() { await this._client.query("BEGIN"); this._state.inTxn = true; }
    async commit() { await this._client.query("COMMIT"); this._state.inTxn = false; }
    async rollback() { await this._client.query("ROLLBACK"); this._state.inTxn = false; }
    async ping() { await this._client.query("SELECT 1"); }
    release() {
        if (!this._release) return;
        const fn = this._release; this._release = null;
        if (this._state.inTxn) { this._client.query("ROLLBACK").catch(() => {}).finally(() => fn()); } else fn();
    }
    destroy() { if (this._release) { const fn = this._release; this._release = null; fn(true); } }
    end() { this.release(); }
    on() { return this; }
}

function createPgPool(opts) {
    const savepoints = opts.statementSavepoints !== false;
    const pg = new Pool({
        connectionString: opts.connectionString,
        host: opts.host, port: opts.port ? Number(opts.port) : undefined, user: opts.user, password: opts.password, database: opts.database,
        ssl: opts.ssl,
        max: opts.max || 30,
        idleTimeoutMillis: opts.idleTimeoutMillis || 60000,
        connectionTimeoutMillis: opts.connectionTimeoutMillis || 10000,
        keepAlive: true, keepAliveInitialDelayMillis: 10000,
        statement_timeout: opts.statementTimeoutMs || 30000,
        lock_timeout: (opts.lockTimeoutS || 20) * 1000,
        idle_in_transaction_session_timeout: opts.idleInTxnMs || 60000,
        application_name: opts.applicationName || "nexora-backend",
        options: "-c TimeZone=UTC"
    });
    const pool = {
        async query(sql, params) {
            const client = await pg.connect();
            const state = { inTxn: false, lastInsertId: 0, savepoints };
            try { return await run(client, state, sql, params); } finally { client.release(); }
        },
        async execute(sql, params) { return pool.query(sql, params); },
        async getConnection() {
            const client = await pg.connect();
            return new PgConnection(client, (destroy) => client.release(destroy === true), savepoints);
        },
        async end() { return pg.end(); },
        on(event, fn) { pg.on(event, fn); return pool; },
        raw: pg,
        // shape db.js / health checks used to read from mysql2's internals
        pool: {
            config: { connectionLimit: opts.max || 30 },
            get _allConnections() { return { length: pg.totalCount }; },
            get _freeConnections() { return { length: pg.idleCount }; },
            get _connectionQueue() { return { length: pg.waitingCount }; },
            on(event, fn) { if (event === "enqueue") pg.on("connect", () => {}); return this; }
        }
    };
    return pool;
}

module.exports = { createPgPool, mysqlifyError, _resetMetaCache: () => metaCache.clear() };
