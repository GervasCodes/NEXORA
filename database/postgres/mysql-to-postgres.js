#!/usr/bin/env node
/**
 * NEXORA  MySQL -> PostgreSQL migrator.
 *
 * Reads the LIVE MySQL schema (information_schema), recreates it in PostgreSQL,
 * copies every row, then adds indexes / foreign keys / triggers and verifies the
 * result table by table. The source MySQL database is only ever READ.
 *
 *   MYSQL_URL=mysql://user:pass@host:port/db?ssl-mode=REQUIRED \
 *   POSTGRES_URL=postgres://user:pass@host:port/db?sslmode=require \
 *   node postgres/mysql-to-postgres.js [--drop] [--dry-run] [--ddl-out=file.sql] [--verify-only]
 *
 *   --drop         empty the target "public" schema first (required if it has tables)
 *   --dry-run      only print what would be created, copy nothing
 *   --ddl-out=F    also write the generated PostgreSQL DDL to file F
 *   --verify-only  skip migration, just compare counts/sums between the two databases
 *
 * Type mapping (chosen so the app sees the same values it saw with MySQL):
 *   tinyint/boolean -> smallint (still 0/1)    enum -> varchar + CHECK
 *   int unsigned -> bigint                      datetime/timestamp -> timestamptz (UTC)
 *   json -> jsonb                               decimal -> numeric(p,s)
 *   AUTO_INCREMENT -> identity column           ON UPDATE CURRENT_TIMESTAMP -> trigger
 *   email/username/code/slug/... unique columns -> citext (MySQL compared them case-insensitively)
 *   FULLTEXT -> GIN full-text index
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { pipeline } = require("stream/promises");
const { Transform } = require("stream");
const mysql = require("mysql2");
const { Client } = require("pg");
const { from: copyFrom } = require("pg-copy-streams");

const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const opt = (n) => (args.find((a) => a.startsWith(`--${n}=`)) || "").split("=").slice(1).join("=");

// ---------------------------------------------------------------- connections
function parseUrl(raw, label) {
    if (!raw) throw new Error(`${label} is not set`);
    const u = new URL(raw);
    return {
        host: u.hostname,
        port: u.port ? Number(u.port) : undefined,
        user: decodeURIComponent(u.username),
        password: decodeURIComponent(u.password),
        database: decodeURIComponent(u.pathname.replace(/^\//, "")),
        params: Object.fromEntries(u.searchParams.entries())
    };
}
function sslFor(p, caEnv) {
    const mode = (p.params["ssl-mode"] || p.params.sslmode || process.env.DB_SSL_MODE || "").toLowerCase();
    if (!mode || mode === "disable" || mode === "disabled") return undefined;
    const ca = process.env[caEnv];
    return ca ? { ca: ca.replace(/\\n/g, "\n") } : { rejectUnauthorized: false };
}
const MYSQL_TYPECAST = (field, next) => (field.type === "BLOB" ? next() : field.string("utf8"));

function mysqlConnect() {
    const p = parseUrl(process.env.MYSQL_URL, "MYSQL_URL");
    const conn = mysql.createConnection({
        host: p.host, port: p.port || 3306, user: p.user, password: p.password, database: p.database,
        ssl: sslFor(p, "MYSQL_CA"), typeCast: MYSQL_TYPECAST, charset: "utf8mb4", connectTimeout: 20000
    });
    return new Promise((res, rej) => conn.connect((e) => {
        if (e) return rej(e);
        // Read every TIMESTAMP in UTC so values copied to timestamptz are exact.
        conn.query("SET time_zone = '+00:00'", (e2) => (e2 ? rej(e2) : res({ conn, db: p.database })));
    }));
}
const q = (conn, sql, params) =>
    new Promise((res, rej) => conn.query(sql, params, (e, rows) => (e ? rej(e) : res(rows))));

async function pgConnect() {
    const p = parseUrl(process.env.POSTGRES_URL, "POSTGRES_URL");
    const c = new Client({
        host: p.host, port: p.port || 5432, user: p.user, password: p.password, database: p.database,
        ssl: sslFor({ params: { sslmode: p.params.sslmode || "require" } }, "POSTGRES_CA"),
        connectionTimeoutMillis: 20000
    });
    await c.connect();
    await c.query("SET TIME ZONE 'UTC'");
    return c;
}

// --------------------------------------------------------------------- naming
const qi = (s) => `"${String(s).replace(/"/g, '""')}"`;
const ql = (s) => `'${String(s).replace(/'/g, "''")}'`;
function idxName(table, name) {
    const full = `${table}__${name}`;
    if (full.length <= 63) return full;
    return full.slice(0, 54) + "_" + crypto.createHash("md5").update(full).digest("hex").slice(0, 8);
}
// Columns MySQL compared case-insensitively that the app looks up by value.
const CITEXT_NAME = /(^|_)(email|username|code|slug|name|number|reference|receipt_no|purchase_no|barcode|phone|term)$/;
const NOT_CITEXT = /hash|token|key|endpoint|filename|sub$/;

// Generated (virtual/stored) columns need a hand-written PostgreSQL expression.
const GENERATED_OVERRIDES = {
    "buyer_wallet_transactions.dedupe_key":
        "CASE WHEN reference_type = 'topup' AND type = 'credit' THEN 'topup:' || reference_id::text " +
        "WHEN reference_type = 'order_payment' AND type = 'debit' THEN 'order_payment:' || payment_id::text ELSE NULL END"
};

// ------------------------------------------------------------- type mapping
function mapType(c, citext) {
    const dt = c.DATA_TYPE.toLowerCase();
    const unsigned = /unsigned/i.test(c.COLUMN_TYPE);
    switch (dt) {
        case "tinyint": return "smallint";
        case "smallint": return unsigned ? "integer" : "smallint";
        case "mediumint": return "integer";
        case "int": case "integer": return unsigned ? "bigint" : "integer";
        case "bigint": return "bigint"; // unsigned values above 2^63 do not occur in practice
        case "decimal": case "numeric": return `numeric(${c.NUMERIC_PRECISION},${c.NUMERIC_SCALE || 0})`;
        case "double": return "double precision";
        case "float": return "real";
        case "varchar": case "char": return citext ? "citext" : `varchar(${c.CHARACTER_MAXIMUM_LENGTH})`;
        case "tinytext": case "text": case "mediumtext": case "longtext": return citext ? "citext" : "text";
        case "json": return "jsonb";
        case "enum": return "varchar(64)";
        case "date": return "date";
        case "datetime": case "timestamp": return "timestamptz";
        case "time": return "time";
        case "year": return "smallint";
        case "blob": case "tinyblob": case "mediumblob": case "longblob": case "binary": case "varbinary": return "bytea";
        default: throw new Error(`Unmapped MySQL type "${c.COLUMN_TYPE}" on ${c.TABLE_NAME}.${c.COLUMN_NAME}`);
    }
}
function mapDefault(c, pgType) {
    if (c.COLUMN_DEFAULT === null || c.COLUMN_DEFAULT === undefined) return "";
    const d = String(c.COLUMN_DEFAULT);
    if (/^current_timestamp/i.test(d) || /^now\(/i.test(d)) return " DEFAULT now()";
    if (/DEFAULT_GENERATED/i.test(c.EXTRA)) {
        if (/^json_array\(\)$/i.test(d.replace(/[()]/g, "") + "()") || /^\(?json_array\(\)\)?$/i.test(d)) return " DEFAULT '[]'::jsonb";
        if (/^\(?json_object\(\)\)?$/i.test(d)) return " DEFAULT '{}'::jsonb";
        throw new Error(`Expression default on ${c.TABLE_NAME}.${c.COLUMN_NAME}: ${d} - add a mapping in mapDefault()`);
    }
    if (/^(smallint|integer|bigint|numeric|double|real)/.test(pgType)) {
        if (!/^-?\d+(\.\d+)?$/.test(d)) throw new Error(`Odd numeric default on ${c.TABLE_NAME}.${c.COLUMN_NAME}: ${d}`);
        return ` DEFAULT ${d}`;
    }
    if (pgType === "jsonb") return ` DEFAULT ${ql(d)}::jsonb`;
    return ` DEFAULT ${ql(d)}`;
}
function convertCheck(clause) {
    return clause
        .replace(/_utf8mb4\\*'/g, "'")
        .replace(/\\'/g, "'")
        .replace(/`/g, '"');
}

// ----------------------------------------------------------------- introspect
async function introspect(conn, db) {
    const cols = await q(conn, `SELECT TABLE_NAME, COLUMN_NAME, ORDINAL_POSITION, COLUMN_DEFAULT, IS_NULLABLE, DATA_TYPE,
        COLUMN_TYPE, CHARACTER_MAXIMUM_LENGTH, NUMERIC_PRECISION, NUMERIC_SCALE, EXTRA, GENERATION_EXPRESSION
        FROM information_schema.columns WHERE table_schema = ? ORDER BY TABLE_NAME, ORDINAL_POSITION`, [db]);
    const tables = await q(conn, `SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = ? AND table_type = 'BASE TABLE' ORDER BY TABLE_NAME`, [db]);
    const stats = await q(conn, `SELECT TABLE_NAME, INDEX_NAME, NON_UNIQUE, SEQ_IN_INDEX, COLUMN_NAME, \`COLLATION\` AS COLL, SUB_PART, INDEX_TYPE, EXPRESSION
        FROM information_schema.statistics WHERE table_schema = ? ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX`, [db]);
    const fks = await q(conn, `SELECT k.TABLE_NAME, k.CONSTRAINT_NAME, k.COLUMN_NAME, k.REFERENCED_TABLE_NAME, k.REFERENCED_COLUMN_NAME,
        k.ORDINAL_POSITION, r.DELETE_RULE, r.UPDATE_RULE
        FROM information_schema.key_column_usage k JOIN information_schema.referential_constraints r
          ON r.constraint_schema = k.constraint_schema AND r.constraint_name = k.constraint_name AND r.table_name = k.table_name
        WHERE k.table_schema = ? AND k.referenced_table_name IS NOT NULL ORDER BY k.TABLE_NAME, k.CONSTRAINT_NAME, k.ORDINAL_POSITION`, [db]);
    const checks = await q(conn, `SELECT tc.TABLE_NAME, cc.CONSTRAINT_NAME, cc.CHECK_CLAUSE
        FROM information_schema.table_constraints tc JOIN information_schema.check_constraints cc
          ON cc.constraint_schema = tc.constraint_schema AND cc.constraint_name = tc.constraint_name
        WHERE tc.table_schema = ? AND tc.constraint_type = 'CHECK'`, [db]);

    const model = new Map();
    for (const t of tables) model.set(t.TABLE_NAME, { name: t.TABLE_NAME, cols: [], indexes: new Map(), fks: new Map(), checks: [] });
    for (const c of cols) if (model.has(c.TABLE_NAME)) model.get(c.TABLE_NAME).cols.push(c);
    for (const s of stats) {
        const t = model.get(s.TABLE_NAME); if (!t) continue;
        if (!t.indexes.has(s.INDEX_NAME)) t.indexes.set(s.INDEX_NAME, { name: s.INDEX_NAME, unique: Number(s.NON_UNIQUE) === 0, type: s.INDEX_TYPE, parts: [] });
        t.indexes.get(s.INDEX_NAME).parts.push({ col: s.COLUMN_NAME, desc: s.COLL === "D", sub: s.SUB_PART, expr: s.EXPRESSION });
    }
    for (const f of fks) {
        const t = model.get(f.TABLE_NAME); if (!t) continue;
        if (!t.fks.has(f.CONSTRAINT_NAME)) t.fks.set(f.CONSTRAINT_NAME, { name: f.CONSTRAINT_NAME, ref: f.REFERENCED_TABLE_NAME, cols: [], refCols: [], del: f.DELETE_RULE, upd: f.UPDATE_RULE });
        const x = t.fks.get(f.CONSTRAINT_NAME); x.cols.push(f.COLUMN_NAME); x.refCols.push(f.REFERENCED_COLUMN_NAME);
    }
    for (const c of checks) if (model.has(c.TABLE_NAME)) model.get(c.TABLE_NAME).checks.push(c);
    return model;
}

// --------------------------------------------------------------------- DDL
function buildDdl(model) {
    const pre = [], post = [], warnings = [];
    pre.push("CREATE EXTENSION IF NOT EXISTS citext;", "CREATE EXTENSION IF NOT EXISTS pg_trgm;");
    const meta = new Map(); // table -> { cols: [{name,pg,generated,enumVals}], identity }

    for (const t of model.values()) {
        const uniqueCols = new Set();
        for (const ix of t.indexes.values()) if (ix.unique) ix.parts.forEach((p) => p.col && uniqueCols.add(p.col));
        const lines = [], cmeta = [];
        let identity = null;
        for (const c of t.cols) {
            const generated = /GENERATED/i.test(c.EXTRA) && c.GENERATION_EXPRESSION;
            const wantCitext = ["varchar", "char", "text"].includes(c.DATA_TYPE) && uniqueCols.has(c.COLUMN_NAME) &&
                CITEXT_NAME.test(c.COLUMN_NAME) && !NOT_CITEXT.test(c.COLUMN_NAME);
            const pg = mapType(c, wantCitext);
            let line = `${qi(c.COLUMN_NAME)} ${pg}`;
            if (generated) {
                const key = `${t.name}.${c.COLUMN_NAME}`;
                if (!GENERATED_OVERRIDES[key]) throw new Error(`Generated column ${key} needs an entry in GENERATED_OVERRIDES`);
                line += ` GENERATED ALWAYS AS (${GENERATED_OVERRIDES[key]}) STORED`;
            } else {
                if (/auto_increment/i.test(c.EXTRA)) { line += " GENERATED BY DEFAULT AS IDENTITY"; identity = c.COLUMN_NAME; }
                else line += mapDefault(c, pg);
                if (c.IS_NULLABLE === "NO") line += " NOT NULL";
            }
            let enumVals = null;
            if (c.DATA_TYPE === "enum") {
                enumVals = [...c.COLUMN_TYPE.matchAll(/'((?:[^']|'')*)'/g)].map((m) => m[1].replace(/''/g, "'"));
                lines.push(line);
                lines.push(`CONSTRAINT ${qi(`${t.name}_${c.COLUMN_NAME}_enum`.slice(0, 63))} CHECK (${qi(c.COLUMN_NAME)} IN (${enumVals.map(ql).join(", ")}))`);
            } else lines.push(line);
            cmeta.push({ name: c.COLUMN_NAME, pg, generated: !!generated, mysqlType: c.DATA_TYPE, nullable: c.IS_NULLABLE === "YES" });
        }
        const pk = t.indexes.get("PRIMARY");
        if (pk) lines.push(`PRIMARY KEY (${pk.parts.map((p) => qi(p.col)).join(", ")})`);
        for (const ck of t.checks) lines.push(`CONSTRAINT ${qi(ck.CONSTRAINT_NAME.slice(0, 63))} CHECK ${convertCheck(ck.CHECK_CLAUSE)}`);
        pre.push(`CREATE TABLE ${qi(t.name)} (\n    ${lines.join(",\n    ")}\n);`);
        meta.set(t.name, { cols: cmeta, identity });

        for (const ix of t.indexes.values()) {
            if (ix.name === "PRIMARY") continue;
            const name = qi(idxName(t.name, ix.name));
            if (ix.type === "FULLTEXT") {
                const expr = ix.parts.map((p) => `coalesce(${qi(p.col)}::text, '')`).join(" || ' ' || ");
                post.push(`CREATE INDEX ${name} ON ${qi(t.name)} USING gin (to_tsvector('simple', ${expr}));`);
                continue;
            }
            const parts = ix.parts.map((p) => {
                if (p.expr) { warnings.push(`Functional index ${t.name}.${ix.name} skipped (expression: ${p.expr})`); return null; }
                const colMeta = t.cols.find((c) => c.COLUMN_NAME === p.col);
                const big = p.sub && colMeta && (colMeta.CHARACTER_MAXIMUM_LENGTH || 0) > 1000;
                return (big ? `(left(${qi(p.col)}, ${p.sub}))` : qi(p.col)) + (p.desc ? " DESC" : "");
            });
            if (parts.includes(null)) continue;
            post.push(`CREATE ${ix.unique ? "UNIQUE " : ""}INDEX ${name} ON ${qi(t.name)} (${parts.join(", ")});`);
        }
    }
    const fkSql = [];
    for (const t of model.values()) {
        for (const f of t.fks.values()) {
            fkSql.push(`ALTER TABLE ${qi(t.name)} ADD CONSTRAINT ${qi(f.name.slice(0, 63))} FOREIGN KEY (${f.cols.map(qi).join(", ")}) ` +
                `REFERENCES ${qi(f.ref)} (${f.refCols.map(qi).join(", ")}) ON DELETE ${f.del} ON UPDATE ${f.upd};`);
        }
    }
    const triggers = [`CREATE OR REPLACE FUNCTION nx_touch_column() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW := jsonb_populate_record(NEW, jsonb_build_object(TG_ARGV[0], now()));
    RETURN NEW;
END $$;`];
    for (const t of model.values()) {
        for (const c of t.cols) {
            if (/on update current_timestamp/i.test(c.EXTRA)) {
                triggers.push(`CREATE TRIGGER ${qi(`trg_${t.name}_${c.COLUMN_NAME}`.slice(0, 63))} BEFORE UPDATE ON ${qi(t.name)} FOR EACH ROW ` +
                    `WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION nx_touch_column(${ql(c.COLUMN_NAME)});`);
            }
        }
    }
    return { pre, post, fkSql, triggers, meta, warnings };
}

// ----------------------------------------------------------------- data copy
const csvCell = (v) => (v === null || v === undefined ? "" : `"${String(v).replace(/\u0000/g, "").replace(/"/g, '""')}"`);
function convertValue(v, c) {
    if (v === null || v === undefined) return null;
    if (c.pg === "timestamptz") return /^0000-00-00/.test(v) ? null : `${v}+00`;
    if (c.pg === "date") return /^0000-00-00/.test(v) ? null : v;
    if (c.pg === "bytea") return null;
    return v;
}
async function copyTable(my, pg, table, meta) {
    const cols = meta.cols.filter((c) => !c.generated);
    const sel = `SELECT ${cols.map((c) => `\`${c.name}\``).join(", ")} FROM \`${table}\``;
    const stream = my.query({ sql: sel, rowsAsArray: true, typeCast: MYSQL_TYPECAST }).stream({ highWaterMark: 500 });
    const toCsv = new Transform({
        writableObjectMode: true,
        transform(row, _e, cb) { cb(null, row.map((v, i) => csvCell(convertValue(v, cols[i]))).join(",") + "\n"); }
    });
    const sink = pg.query(copyFrom(`COPY ${qi(table)} (${cols.map((c) => qi(c.name)).join(", ")}) FROM STDIN WITH (FORMAT csv)`));
    await pipeline(stream, toCsv, sink);
    return sink.rowCount;
}

// ---------------------------------------------------------------- verification
async function verify(my, pg, model, meta) {
    const problems = [];
    const rows = [];
    for (const t of model.values()) {
        const m = meta.get(t.name);
        const numeric = m.cols.filter((c) => /^(smallint|integer|bigint|numeric|double|real)/.test(c.pg) && !c.generated);
        const nn = m.cols.filter((c) => !c.generated);
        const texty = nn.filter((c) => ["varchar", "char", "text", "mediumtext", "longtext", "tinytext", "enum"].includes(c.mysqlType));
        const timey = nn.filter((c) => ["datetime", "timestamp"].includes(c.mysqlType));
        const datey = nn.filter((c) => c.mysqlType === "date");
        const selMy = [`COUNT(*) AS n`, ...numeric.map((c, i) => `COALESCE(SUM(\`${c.name}\`),0) AS s${i}`), ...nn.map((c, i) => `COUNT(\`${c.name}\`) AS c${i}`),
            ...texty.map((c, i) => `COALESCE(SUM(CONV(LEFT(MD5(\`${c.name}\`),8),16,10)),0) AS h${i}`),
            ...timey.map((c, i) => `COALESCE(SUM(UNIX_TIMESTAMP(\`${c.name}\`)),0) AS t${i}`),
            ...datey.map((c, i) => `COALESCE(SUM(DATEDIFF(\`${c.name}\`,'1970-01-01')),0) AS d${i}`)].join(", ");
        const selPg = [`COUNT(*) AS n`, ...numeric.map((c, i) => `COALESCE(SUM(${qi(c.name)}::numeric),0) AS s${i}`), ...nn.map((c, i) => `COUNT(${qi(c.name)}) AS c${i}`),
            ...texty.map((c, i) => `COALESCE(SUM(('x'||left(md5(${qi(c.name)}::text),8))::bit(32)::bigint),0) AS h${i}`),
            ...timey.map((c, i) => `COALESCE(SUM(EXTRACT(EPOCH FROM ${qi(c.name)})),0) AS t${i}`),
            ...datey.map((c, i) => `COALESCE(SUM(${qi(c.name)} - date '1970-01-01'),0) AS d${i}`)].join(", ");
        const a = (await q(my, `SELECT ${selMy} FROM \`${t.name}\``))[0];
        const b = (await pg.query(`SELECT ${selPg} FROM ${qi(t.name)}`)).rows[0];
        const bad = [];
        if (Number(a.n) !== Number(b.n)) bad.push(`rows mysql=${a.n} postgres=${b.n}`);
        numeric.forEach((c, i) => { if (Math.abs(Number(a[`s${i}`]) - Number(b[`s${i}`])) > 1e-6 * Math.max(1, Math.abs(Number(a[`s${i}`])))) bad.push(`SUM(${c.name}) mysql=${a[`s${i}`]} postgres=${b[`s${i}`]}`); });
        nn.forEach((c, i) => { if (Number(a[`c${i}`]) !== Number(b[`c${i}`])) bad.push(`non-null ${c.name} mysql=${a[`c${i}`]} postgres=${b[`c${i}`]}`); });
        texty.forEach((c, i) => { if (String(a[`h${i}`]) !== String(b[`h${i}`])) bad.push(`TEXT CONTENT differs in ${c.name}`); });
        timey.forEach((c, i) => { if (Math.abs(Number(a[`t${i}`]) - Number(b[`t${i}`])) > 0.5) bad.push(`TIMESTAMPS differ in ${c.name}`); });
        datey.forEach((c, i) => { if (Number(a[`d${i}`]) !== Number(b[`d${i}`])) bad.push(`DATES differ in ${c.name}`); });
        rows.push({ table: t.name, rows: Number(b.n), ok: bad.length === 0 });
        if (bad.length) problems.push(`${t.name}: ${bad.join("; ")}`);
    }
    // Structure: unique indexes, foreign keys and CHECK constraints must all have arrived.
    const pgUniq = (await pg.query(`SELECT t.relname AS tbl, count(*)::int AS n FROM pg_index i JOIN pg_class t ON t.oid = i.indrelid
        JOIN pg_namespace ns ON ns.oid = t.relnamespace WHERE ns.nspname = 'public' AND i.indisunique AND NOT i.indisprimary GROUP BY 1`)).rows;
    const pgFk = (await pg.query(`SELECT conrelid::regclass::text AS tbl, count(*)::int AS n FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace GROUP BY 1`)).rows;
    const pgChk = (await pg.query(`SELECT conrelid::regclass::text AS tbl, count(*)::int AS n FROM pg_constraint WHERE contype = 'c' AND connamespace = 'public'::regnamespace AND conname NOT LIKE '%\\_enum' GROUP BY 1`)).rows;
    const toMap = (r) => Object.fromEntries(r.map((x) => [x.tbl.replace(/"/g, ""), x.n]));
    const mu = toMap(pgUniq), mf = toMap(pgFk), mc = toMap(pgChk);
    for (const t of model.values()) {
        const wantU = [...t.indexes.values()].filter((i) => i.unique && i.name !== "PRIMARY").length;
        const wantF = t.fks.size, wantC = t.checks.length;
        if ((mu[t.name] || 0) !== wantU) problems.push(`${t.name}: unique indexes mysql=${wantU} postgres=${mu[t.name] || 0}`);
        if ((mf[t.name] || 0) !== wantF) problems.push(`${t.name}: foreign keys mysql=${wantF} postgres=${mf[t.name] || 0}`);
        if ((mc[t.name] || 0) !== wantC) problems.push(`${t.name}: CHECK constraints mysql=${wantC} postgres=${mc[t.name] || 0}`);
    }
    return { problems, rows };
}

// ------------------------------------------------------------------------ main
(async () => {
    const t0 = Date.now();
    const { conn: my, db } = await mysqlConnect();
    console.log(`MySQL source connected (database "${db}")`);
    const model = await introspect(my, db);
    const ddl = buildDdl(model);
    console.log(`Found ${model.size} tables.`);
    ddl.warnings.forEach((w) => console.warn("  warning:", w));

    const allSql = [...ddl.pre, "-- after data load", ...ddl.post, ...ddl.fkSql, ...ddl.triggers].join("\n\n");
    if (opt("ddl-out")) { fs.writeFileSync(opt("ddl-out"), allSql + "\n"); console.log(`DDL written to ${opt("ddl-out")}`); }
    if (has("--dry-run")) { console.log(allSql.slice(0, 3000) + "\n... (truncated) ..."); my.end(); return; }

    const pg = await pgConnect();
    console.log("PostgreSQL target connected");

    if (!has("--verify-only")) {
        const existing = (await pg.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public'")).rows[0].n;
        if (existing > 0) {
            if (!has("--drop")) throw new Error(`Target already has ${existing} tables in schema "public". Re-run with --drop to empty it first (this deletes everything in the TARGET only).`);
            console.log("Emptying target schema public ...");
            await pg.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
        }
        for (const s of ddl.pre) {
            try { await pg.query(s); } catch (e) { if (/CREATE EXTENSION/.test(s)) { console.warn("  warning: could not enable extension:", e.message); } else throw new Error(`${e.message}\n--- while running:\n${s}`); }
        }
        console.log(`Created ${model.size} tables. Copying data ...`);
        let total = 0;
        for (const t of model.values()) {
            const n = await copyTable(my, pg, t.name, ddl.meta.get(t.name));
            total += n;
            console.log(`  ${t.name.padEnd(40)} ${String(n).padStart(8)} rows`);
        }
        console.log(`Copied ${total} rows. Building indexes, foreign keys, triggers ...`);
        for (const s of [...ddl.post, ...ddl.fkSql, ...ddl.triggers]) {
            try { await pg.query(s); } catch (e) { throw new Error(`${e.message}\n--- while running:\n${s}`); }
        }
        for (const t of model.values()) {
            const id = ddl.meta.get(t.name).identity;
            if (id) await pg.query(`SELECT setval(pg_get_serial_sequence($1, $2), COALESCE((SELECT MAX(${qi(id)}) FROM ${qi(t.name)}), 0) + 1, false)`, [`public.${t.name}`, id]);
        }
        await pg.query("ANALYZE");
    }

    console.log("Verifying every table (row counts, sums, text content hashes, timestamps, unique indexes, foreign keys, checks) ...");
    const meta = ddl.meta;
    const res = await verify(my, pg, model, meta);
    await pg.end(); my.end();
    if (res.problems.length) {
        console.error(`\nVERIFICATION FAILED for ${res.problems.length} table(s):`);
        res.problems.forEach((p) => console.error("  - " + p));
        process.exit(2);
    }
    console.log(`\nOK - all ${res.rows.length} tables match (${res.rows.reduce((s, r) => s + r.rows, 0)} rows) in ${((Date.now() - t0) / 1000).toFixed(1)}s.`);
})().catch((e) => { console.error("\nMIGRATION FAILED:", e.message); process.exit(1); });
