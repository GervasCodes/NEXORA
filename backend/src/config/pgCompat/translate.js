/* eslint-disable no-control-regex -- the translator tags masked literals and parameters with control characters that cannot occur in SQL text */
/**
 * MySQL -> PostgreSQL SQL translator (pure functions, no I/O).
 *
 * NEXORA's repositories are written in MySQL dialect. When DB_CLIENT=postgres
 * every statement passes through translate() right before it is sent, so the
 * same source runs on either engine and a rollback is just an env-var change.
 *
 * translate(sql) returns:
 *   text        PostgreSQL SQL; parameters are written as @@P<i>@@ markers (i = index of
 *               the original "?"), resolved to $n by bindParams() in pool.js
 *   kind        select | insert | update | delete | begin | commit | rollback | other
 *   insert      for INSERT: { table, cols, ignore, onDuplicate, returningCol }
 *   tsParams    original param indexes that hold MySQL boolean-mode search strings
 *   lastInsertIdQuery  true for "SELECT LAST_INSERT_ID() ..." (answered from the connection)
 */
"use strict";

const MARK_OPEN = "\u0001";   // masked literal  \u0001<n>\u0002
const MARK_CLOSE = "\u0002";
const P_OPEN = "\u0003";      // parameter       \u0003<i>\u0004
const P_CLOSE = "\u0004";

// ------------------------------------------------------------------ masking
function mask(sql) {
    const lits = [];
    let out = "";
    let pIndex = 0;
    const push = (text) => { lits.push(text); return `${MARK_OPEN}${lits.length - 1}${MARK_CLOSE}`; };
    for (let i = 0; i < sql.length;) {
        const ch = sql[i];
        const next = sql[i + 1];
        if (ch === "-" && next === "-" && (sql[i + 2] === " " || sql[i + 2] === "\n" || i + 2 >= sql.length || sql[i + 2] === "\t")) {
            while (i < sql.length && sql[i] !== "\n") i++;
            out += " ";
        } else if (ch === "#") {
            while (i < sql.length && sql[i] !== "\n") i++;
            out += " ";
        } else if (ch === "/" && next === "*") {
            const end = sql.indexOf("*/", i + 2);
            i = end === -1 ? sql.length : end + 2;
            out += " ";
        } else if (ch === "'") {
            let j = i + 1, val = "";
            while (j < sql.length) {
                const c = sql[j];
                if (c === "\\" && j + 1 < sql.length) {
                    const e = sql[j + 1];
                    const map = { n: "\n", r: "\r", t: "\t", "0": "", b: "\b", Z: "\x1a", "'": "'", '"': '"', "\\": "\\" };
                    if (e === "%" || e === "_") val += "\\" + e;      // LIKE escapes stay as they are
                    else val += e in map ? map[e] : e;
                    j += 2;
                } else if (c === "'" && sql[j + 1] === "'") { val += "'"; j += 2; }
                else if (c === "'") { j++; break; }
                else { val += c; j++; }
            }
            out += push(`'${val.replace(/'/g, "''")}'`);
            i = j;
        } else if (ch === "`") {
            const end = sql.indexOf("`", i + 1);
            out += push(`"${sql.slice(i + 1, end)}"`);
            i = end + 1;
        } else if (ch === '"') {
            const end = sql.indexOf('"', i + 1);
            out += push(sql.slice(i, end + 1));
            i = end + 1;
        } else if (ch === "?") {
            out += `${P_OPEN}${pIndex++}${P_CLOSE}`;
            i++;
        } else { out += ch; i++; }
    }
    return { text: out, lits, paramCount: pIndex };
}
const unmask = (text, lits) => text.replace(new RegExp(`${MARK_OPEN}(\\d+)${MARK_CLOSE}`, "g"), (_, n) => lits[Number(n)]);
const P = "[\\u0003]\\d+[\\u0004]";   // regex source for one parameter marker

// ------------------------------------------------------------ call rewriting
function splitArgs(s) {
    const args = []; let depth = 0, cur = "";
    for (const ch of s) {
        if (ch === "(") depth++; else if (ch === ")") depth--;
        if (ch === "," && depth === 0) { args.push(cur.trim()); cur = ""; } else cur += ch;
    }
    if (cur.trim() !== "" || args.length) args.push(cur.trim());
    return args;
}
// Rewrites every NAME( ... ) call, innermost first. fn(args, rawInside) -> string, or null to keep the call as is.
function rewriteCallsSafe(text, name, fn) {
    // protect by replacing the first letter with \u0005<letter> so the regex skips kept calls
    const re = new RegExp(`(?<![\\w.\\u0005])${name}\\s*\\(`, "gi");
    let guard = 0;
    for (;;) {
        let m, last = null;
        re.lastIndex = 0;
        while ((m = re.exec(text))) last = m;
        if (!last || guard++ > 1000) break;
        const start = last.index, open = start + last[0].length;
        let depth = 1, j = open;
        while (j < text.length && depth > 0) { if (text[j] === "(") depth++; else if (text[j] === ")") depth--; j++; }
        const inside = text.slice(open, j - 1);
        const rep = fn(splitArgs(inside), inside);
        if (rep === null) text = text.slice(0, start) + "\u0005" + text.slice(start);
        else {
            // a replacement that starts with the same function name must not be rewritten again
            const guardMark = new RegExp(`^${name}\\s*\\(`, "i").test(rep) ? "\u0005" : "";
            text = text.slice(0, start) + guardMark + rep + text.slice(j);
        }
    }
    return text;
}
const unprotect = (t) => t.replace(/\u0005/g, "");

// ------------------------------------------------------------ date helpers
const UNIT_SECONDS = { SECOND: 1, MINUTE: 60, HOUR: 3600, DAY: 86400, WEEK: 604800 };
function intervalSql(amount, unit) {
    const u = unit.toUpperCase().replace(/S$/, "").toLowerCase();
    if (/^-?\d+(\.\d+)?$/.test(amount.trim())) return `INTERVAL '${amount.trim()} ${u}'`;
    return `((${amount})::numeric * INTERVAL '1 ${u}')`;
}
// INTERVAL <amount> <unit> where amount may be a number, ?, identifier, (expr), CASE..END or fn(...)
function rewriteIntervals(t) {
    const UNITS = "SECOND|MINUTE|HOUR|DAY|WEEK|MONTH|YEAR";
    const re = /\bINTERVAL\s+/gi;
    let out = "", last = 0, m;
    while ((m = re.exec(t))) {
        let i = m.index + m[0].length;
        const start = i;
        let amountEnd = -1;
        const rest = t.slice(i);
        let mm;
        if ((mm = /^CASE\b/i.exec(rest))) {
            let depth = 0; const tok = /\b(CASE|END)\b/gi; tok.lastIndex = i; let x;
            while ((x = tok.exec(t))) { depth += x[1].toUpperCase() === "CASE" ? 1 : -1; if (depth === 0) { amountEnd = x.index + 3; break; } }
        } else if (rest[0] === "(") {
            const close = findMatchingParen(t, i); if (close > 0) amountEnd = close + 1;
        } else if ((mm = /^[A-Za-z_][\w.]*\s*\(/.exec(rest))) {
            const close = findMatchingParen(t, i + mm[0].length - 1); if (close > 0) amountEnd = close + 1;
        } else if ((mm = /^(\u0003\d+\u0004|-?\d+(?:\.\d+)?|[A-Za-z_][\w.]*)/.exec(rest))) amountEnd = i + mm[0].length;
        if (amountEnd < 0) continue;
        const um = new RegExp(`^\\s+(${UNITS})S?\\b`, "i").exec(t.slice(amountEnd));
        if (!um) continue;
        out += t.slice(last, m.index) + intervalSql(t.slice(start, amountEnd), um[1]);
        last = amountEnd + um[0].length;
        re.lastIndex = last;
    }
    return out + t.slice(last);
}

const MYSQL_DATE_FORMAT = { "%Y": "YYYY", "%y": "YY", "%m": "MM", "%c": "FMMM", "%d": "DD", "%e": "FMDD", "%H": "HH24", "%h": "HH12", "%I": "HH12",
    "%i": "MI", "%s": "SS", "%S": "SS", "%p": "AM", "%b": "Mon", "%M": "FMMonth", "%a": "Dy", "%W": "FMDay", "%j": "DDD", "%T": "HH24:MI:SS", "%%": "%", "%u": "IW", "%v": "IW", "%x": "IYYY", "%f": "US" };
function convertDateFormat(lit) {
    const body = lit.slice(1, -1);
    return `'${body.replace(/%[a-zA-Z%]/g, (t) => (MYSQL_DATE_FORMAT[t] ? `${MYSQL_DATE_FORMAT[t]}` : t))}'`;
}

// "boolean looking" expression at top level (outside CASE ... END and nested parens)
function hasTopLevelComparison(expr) {
    let depth = 0, caseDepth = 0, s = "";
    for (let i = 0; i < expr.length; i++) {
        const ch = expr[i];
        if (ch === "(") { depth++; continue; }
        if (ch === ")") { depth--; continue; }
        if (depth === 0) s += ch;
    }
    s = s.replace(/\bCASE\b[\s\S]*?\bEND\b/gi, " ");
    return /(<>|!=|<=|>=|=|<|>|\bIN\b|\bLIKE\b|\bILIKE\b|\bIS\b|\bBETWEEN\b|\bAND\b|\bOR\b|\bNOT\b)/i.test(s) || /^\s*\w+\s*\(/.test(expr) && false;
}


// index of the first regex match at parenthesis depth 0 (or -1)
function findTopLevel(str, re, from = 0) {
    let depth = 0;
    const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
    for (let i = from; i < str.length; i++) {
        const ch = str[i];
        if (ch === "(") depth++; else if (ch === ")") depth--;
        else if (depth === 0) {
            g.lastIndex = i;
            const m = g.exec(str);
            if (m && m.index === i && (i === 0 || !/[\w@]/.test(str[i - 1]) || !/^\w/.test(m[0]))) return i;
        }
    }
    return -1;
}
// MySQL treats a bare 0/1 column as a condition; PostgreSQL needs a boolean.
function boolify(cond) {
    const parts = []; let depth = 0, cur = "", i = 0, between = 0;
    while (i < cond.length) {
        const ch = cond[i];
        if (ch === "(") depth++; else if (ch === ")") depth--;
        if (depth === 0) {
            const rest = cond.slice(i);
            let m;
            if ((m = /^\bBETWEEN\b/i.exec(rest)) && !/\w/.test(cond[i - 1] || " ")) between++;
            if ((m = /^\b(AND|OR)\b/i.exec(rest)) && !/\w/.test(cond[i - 1] || " ")) {
                if (m[1].toUpperCase() === "AND" && between > 0) { between--; cur += m[0]; i += m[0].length; continue; }
                parts.push(cur, m[1].toUpperCase()); cur = ""; i += m[0].length; continue;
            }
        }
        cur += ch; i++;
    }
    parts.push(cur);
    return parts.map((p, idx) => {
        if (idx % 2 === 1) return ` ${p} `;
        const lead = p.match(/^\s*/)[0], trail = p.match(/\s*$/)[0];
        let core = p.trim(), neg = "";
        const nm = core.match(/^NOT\s+/i);
        if (nm) { neg = "NOT "; core = core.slice(nm[0].length); }
        if (/^[A-Za-z_]\w*(\.[A-Za-z_]\w*)?$/.test(core) && !/^(NULL|EXISTS|CURRENT_DATE|CURRENT_TIMESTAMP)$/i.test(core)) core = `(${core} <> 0)`;
        else if (core.startsWith("(") && core.endsWith(")") && findMatchingParen(core, 0) === core.length - 1) core = `(${boolify(core.slice(1, -1))})`;
        return lead + neg + core + trail;
    }).join("");
}
function findMatchingParen(s, open) {
    let d = 0;
    for (let i = open; i < s.length; i++) { if (s[i] === "(") d++; else if (s[i] === ")") { d--; if (d === 0) return i; } }
    return -1;
}
const unwrapParens = (e) => { const t = e.trim(); return t.startsWith("(") && findMatchingParen(t, 0) === t.length - 1 ? t.slice(1, -1) : t; };
const SQL_WORDS = new Set(["NULL", "AND", "OR", "NOT", "IS", "IN", "CASE", "WHEN", "THEN", "ELSE", "END", "EXCLUDED", "LIKE", "ILIKE", "BETWEEN", "INTERVAL",
    "DISTINCT", "AS", "BIGINT", "TEXT", "NUMERIC", "TIMESTAMPTZ", "INTEGER", "INT", "DATE", "TIME", "DOUBLE", "PRECISION", "DECIMAL", "CURRENT_TIMESTAMP", "CURRENT_DATE", "EXISTS", "SELECT", "FROM", "WHERE", "ASC", "DESC", "LIMIT", "ORDER", "BY", "GROUP", "OVER", "PARTITION"]);
// split "a = 1, b = (x = 2)" into [{lhs, rhs}]; fixes qualifiers and boolean values
function fixAssignments(sets, { qualifyBare = false, castCase = false } = {}) {
    return splitArgs(sets).map((a) => {
        const m = a.match(/^\s*("?[\w]+"?(?:\."?[\w]+"?)?)\s*=\s*([\s\S]*)$/);
        if (!m) return a;
        let lhs = m[1].includes(".") ? m[1].split(".").pop() : m[1];
        let rhs = m[2].trim();
        const inner = unwrapParens(rhs);
        // CASE id WHEN ? THEN ? ... END with only parameters has no type of its own: give it the column's type
        const userCase = castCase && /^CASE\b/i.test(rhs) && /\u0003\d+\u0004/.test(rhs);
        if (hasTopLevelComparison(inner) && !/^\s*(SELECT|CASE)\b/i.test(inner)) rhs = `CASE WHEN ${boolify(inner)} THEN 1 ELSE 0 END`;
        if (userCase) rhs = `(${rhs})::@@T:${lhs.replace(/"/g, "")}@@`;
        if (qualifyBare) {
            rhs = rhs.replace(/(?<![\w.@:])([A-Za-z_]\w*)\b(?!\s*\()(?![\w.@:])/g, (full, id) => (SQL_WORDS.has(id.toUpperCase()) ? full : `@@C:${id}@@`));
        }
        return `${lhs} = ${rhs}`;
    }).join(", ");
}
function rewriteUpdate(t) {
    const m = t.match(/^UPDATE\s+("?\w+"?)(?:\s+(?:AS\s+)?("?\w+"?))?\s+(?=\S)/i);
    if (!m) return t;
    let alias = m[2] && !/^(SET|JOIN|INNER|LEFT|CROSS)$/i.test(m[2]) ? m[2] : "";
    const tbl = m[1];
    let rest = t.slice(m[0].length - (alias || !m[2] ? 0 : m[2].length + 1));
    if (!alias && m[2]) rest = `${m[2]} ${rest}`.trim();
    rest = t.slice(m[0].length);
    if (!alias && m[2]) rest = m[2] + " " + rest;
    const setIdx = findTopLevel(rest, /\bSET\b/i);
    if (setIdx < 0) return t;
    const joinText = rest.slice(0, setIdx).trim();
    let after = rest.slice(setIdx + 3);
    const whereIdx = findTopLevel(after, /\bWHERE\b/i);
    const orderIdx = findTopLevel(after, /\bORDER BY\b/i);
    const limitIdx = findTopLevel(after, /\bLIMIT\b/i);
    const ends = [whereIdx, orderIdx, limitIdx].filter((x) => x >= 0).sort((a, b) => a - b);
    const sets = fixAssignments(ends.length ? after.slice(0, ends[0]) : after, { castCase: true });
    let where = "", order = "", limit = "";
    if (whereIdx >= 0) where = after.slice(whereIdx + 5, [orderIdx, limitIdx].filter((x) => x > whereIdx).sort((a, b) => a - b)[0] ?? after.length).trim();
    if (orderIdx >= 0) order = after.slice(orderIdx + 8, limitIdx > orderIdx ? limitIdx : after.length).trim();
    if (limitIdx >= 0) limit = after.slice(limitIdx + 5).trim();

    let from = "", joinConds = [];
    if (joinText) {
        if (/\bLEFT\b|\bRIGHT\b|\bOUTER\b/i.test(joinText)) { const e = new Error("UPDATE with LEFT/RIGHT JOIN is not portable; rewrite with a subquery"); e.code = "NX_UNSUPPORTED_SQL"; throw e; }
        const pieces = joinText.split(/\b(?:INNER\s+)?JOIN\b/i).map((x) => x.trim()).filter(Boolean);
        const froms = [];
        for (const p of pieces) { const mm = p.match(/^([\s\S]+?)\s+ON\s+([\s\S]+)$/i); if (!mm) return t; froms.push(mm[1]); joinConds.push(mm[2]); }
        from = ` FROM ${froms.join(", ")}`;
    }
    const target = `${tbl}${alias ? " " + alias : ""}`;
    const conds = [...joinConds.map((c) => `(${c})`), ...(where ? [`(${where})`] : [])].join(" AND ");
    if (order || limit) {
        if (from) { const e = new Error("UPDATE with JOIN and LIMIT is not portable"); e.code = "NX_UNSUPPORTED_SQL"; throw e; }
        return `UPDATE ${target} SET ${sets} WHERE ctid IN (SELECT ctid FROM ${target}${where ? " WHERE " + where : ""}${order ? " ORDER BY " + order : ""}${limit ? " LIMIT " + limit : ""})`;
    }
    return `UPDATE ${target} SET ${sets}${from}${conds ? " WHERE " + conds : ""}`;
}

// ------------------------------------------------------------------ main
function translate(sqlIn) {
    const { text: masked, lits, paramCount } = mask(String(sqlIn));
    let t = masked.replace(/\s+/g, " ").trim().replace(/;\s*$/, "");
    const info = { kind: "other", insert: null, tsParams: new Set(), lastInsertIdQuery: false, paramCount };

    const head = t.match(/^\s*(\w+)/);
    const verb = head ? head[1].toUpperCase() : "";
    if (/^SELECT LAST_INSERT_ID\(\)/i.test(t)) { info.lastInsertIdQuery = true; info.kind = "select"; info.alias = (t.match(/AS\s+(\w+)/i) || [])[1] || "last_insert_id()"; return { text: t, ...info }; }
    if (/^(START TRANSACTION|BEGIN)(\s+WORK)?(\s+(READ ONLY|READ WRITE|WITH CONSISTENT SNAPSHOT))*$/i.test(t)) return { text: "BEGIN", ...info, kind: "begin" };
    if (/^COMMIT(\s+WORK)?$/i.test(t)) return { text: "COMMIT", ...info, kind: "commit" };
    if (/^ROLLBACK(\s+WORK)?$/i.test(t)) return { text: "ROLLBACK", ...info, kind: "rollback" };
    if (/^SET (SESSION |GLOBAL )?(innodb|max_execution_time|sql_mode|time_zone|names|foreign_key_checks|autocommit)/i.test(t)) return { text: "SELECT 1", ...info, kind: "other", noop: true };

    // INSERT ... ON DUPLICATE KEY UPDATE: handle the SET list while strings are still masked
    if (verb === "INSERT") {
        const d = t.match(/\bON DUPLICATE KEY UPDATE\b/i);
        if (d) {
            let sets = t.slice(d.index + d[0].length);
            sets = sets.replace(/\bVALUES\s*\(\s*"?(\w+)"?\s*\)/gi, "EXCLUDED.$1");
            t = t.slice(0, d.index) + `ON DUPLICATE KEY UPDATE ${fixAssignments(sets, { qualifyBare: true, castCase: true })}`;
        }
    }
    if (verb === "UPDATE") t = rewriteUpdate(t.replace(/\bTRUE\b/gi, "1").replace(/\bFALSE\b/gi, "0"));

    // --- generic keyword-level rewrites -------------------------------------------------
    t = t.replace(/\b(USE|FORCE|IGNORE)\s+(INDEX|KEY)\s*(FOR\s+\w+(\s+BY)?\s*)?\([^)]*\)/gi, " ");
    t = t.replace(/\bSTRAIGHT_JOIN\b/gi, "JOIN").replace(/\bSQL_CALC_FOUND_ROWS\b/gi, "").replace(/\bSQL_NO_CACHE\b/gi, "");
    t = t.replace(/\bTRUE\b/gi, "1").replace(/\bFALSE\b/gi, "0");
    t = t.replace(/\bLOCK IN SHARE MODE\b/gi, "FOR SHARE");
    t = t.replace(/\bLIMIT\s+(\d+|\u0003\d+\u0004)\s*,\s*(\d+|\u0003\d+\u0004)/gi, "LIMIT $2 OFFSET $1");
    t = t.replace(/<=>/g, " IS NOT DISTINCT FROM ");
    t = t.replace(/\b(\w+(?:\.\w+)?)\s+(?:REGEXP|RLIKE)\s+/gi, "$1 ~* ");
    t = t.replace(/(?<![\w])NOT\s+LIKE\b/gi, "NOT ILIKE").replace(/(?<![\w])LIKE\b/gi, "ILIKE");
    t = t.replace(/\bDATABASE\s*\(\s*\)/gi, "current_database()").replace(/\bNOW\s*\(\s*\d*\s*\)/gi, "now()").replace(/\bCURDATE\s*\(\s*\)/gi, "CURRENT_DATE").replace(/\bUTC_TIMESTAMP\s*\(\s*\d*\s*\)/gi, "(now() AT TIME ZONE 'UTC')")
        .replace(/\bCURRENT_TIMESTAMP\s*\(\s*\)/gi, "now()").replace(/\bRAND\s*\(\s*\)/gi, "random()");
    t = rewriteIntervals(t);
    // CAST types
    t = t.replace(/\bAS\s+(UNSIGNED|SIGNED)(\s+INTEGER)?\b/gi, "AS BIGINT").replace(/\bAS\s+CHAR(\s*\(\d+\))?\b/gi, "AS TEXT")
        .replace(/\bAS\s+DATETIME\b/gi, "AS TIMESTAMPTZ").replace(/\bAS\s+DOUBLE\b/gi, "AS DOUBLE PRECISION");
    // "? IS [NOT] NULL" has no type to infer from
    t = t.replace(new RegExp(`(${P})\\s+IS\\s+(NOT\\s+)?NULL\\b`, "gi"), "$1::text IS $2NULL");

    // --- function rewrites ---------------------------------------------------------------
    const R = (name, fn) => { t = rewriteCallsSafe(t, name, fn); };
    R("IFNULL", (a) => `COALESCE(${a.join(", ")})`);
    const asTs = (x) => (new RegExp(`^${P}$`).test(x) ? `${x}::timestamptz` : x);
    const truthy = (c) => boolify(c);
    const castNum = (x) => (new RegExp(`^${P}$`).test(x) ? `${x}::numeric` : new RegExp(P).test(x) ? `(${x})::numeric` : x);
    R("IF", (a) => (a.length === 3 ? `(CASE WHEN ${truthy(a[0])} THEN ${a[1]} ELSE ${a[2]} END)` : null));
    R("DATE_ADD", (a) => `(${asTs(a[0])} + ${a[1]})`);
    R("DATE_SUB", (a) => `(${asTs(a[0])} - ${a[1]})`);
    R("ADDDATE", (a) => `(${asTs(a[0])} + ${a[1]})`);
    R("DATEDIFF", (a) => `((${a[0]})::date - (${a[1]})::date)`);
    R("TIMESTAMPDIFF", (a) => {
        const unit = a[0].toUpperCase();
        const diff = `(${a[2]} - ${a[1]})`;
        if (unit in UNIT_SECONDS) return `FLOOR(EXTRACT(EPOCH FROM ${diff}) / ${UNIT_SECONDS[unit]})::bigint`;
        if (unit === "MONTH") return `((EXTRACT(YEAR FROM age(${a[2]}, ${a[1]})) * 12) + EXTRACT(MONTH FROM age(${a[2]}, ${a[1]})))::bigint`;
        if (unit === "YEAR") return `EXTRACT(YEAR FROM age(${a[2]}, ${a[1]}))::bigint`;
        return null;
    });
    R("DATE_FORMAT", (a) => `to_char(${a[0]}, ${convertDateFormat(unmaskOne(a[1], lits))})`);
    R("DATE", (a) => (a.length === 1 ? `(${a[0]})::date` : null));
    R("YEAR", (a) => `EXTRACT(YEAR FROM ${a[0]})::int`);
    R("MONTH", (a) => `EXTRACT(MONTH FROM ${a[0]})::int`);
    R("DAYOFMONTH", (a) => `EXTRACT(DAY FROM ${a[0]})::int`);
    R("DAY", (a) => `EXTRACT(DAY FROM ${a[0]})::int`);
    R("HOUR", (a) => `EXTRACT(HOUR FROM ${a[0]})::int`);
    R("MINUTE", (a) => `EXTRACT(MINUTE FROM ${a[0]})::int`);
    R("DAYOFWEEK", (a) => `(EXTRACT(DOW FROM ${a[0]})::int + 1)`);
    R("WEEKDAY", (a) => `((EXTRACT(DOW FROM ${a[0]})::int + 6) % 7)`);
    R("WEEK", (a) => `EXTRACT(WEEK FROM ${a[0]})::int`);
    R("LAST_DAY", (a) => `(date_trunc('month', ${a[0]}) + INTERVAL '1 month - 1 day')::date`);
    R("UNIX_TIMESTAMP", (a) => (a.length ? `EXTRACT(EPOCH FROM ${a[0]})::bigint` : "EXTRACT(EPOCH FROM now())::bigint"));
    R("FROM_UNIXTIME", (a) => `to_timestamp(${a[0]})`);
    R("LEAST", (a) => `LEAST(${a.map(castNum).join(", ")})`);
    R("GREATEST", (a) => `GREATEST(${a.map(castNum).join(", ")})`);
    R("FIELD", (a) => `array_position(ARRAY[${a.slice(1).map((x) => `(${x})::text`).join(", ")}], (${a[0]})::text)`);
    R("LOCATE", (a) => `strpos(${a[1]}, ${a[0]})`);
    R("SUBSTRING_INDEX", (a) => (a[2] === "1" ? `split_part(${a[0]}, ${a[1]}, 1)` : null));
    R("ROUND", (a) => (a.length === 2 ? `ROUND((${a[0]})::numeric, ${a[1]})` : null));
    R("CONCAT", (a) => `CONCAT(${a.map((x) => (new RegExp(`^${P}$`).test(x) ? `${x}::text` : x)).join(", ")})`);
    R("CONCAT_WS", (a) => `CONCAT_WS(${a.map((x, i) => (i > 0 && new RegExp(`^${P}$`).test(x) ? `${x}::text` : x)).join(", ")})`);
    R("GROUP_CONCAT", (a, raw) => {
        let body = raw, sep = "','";
        const m = body.match(/\s+SEPARATOR\s+(\u0001\d+\u0002)\s*$/i);
        if (m) { sep = m[1]; body = body.slice(0, m.index); }
        let distinct = ""; if (/^\s*DISTINCT\s+/i.test(body)) { distinct = "DISTINCT "; body = body.replace(/^\s*DISTINCT\s+/i, ""); }
        const ord = body.match(/\s+ORDER BY\s+([\s\S]+)$/i);
        let expr = body, orderBy = "";
        if (ord) { expr = body.slice(0, ord.index); orderBy = ` ORDER BY ${ord[1]}`; }
        return `string_agg(${distinct}(${expr})::text, ${sep}${orderBy})`;
    });
    R("SUM", (a, raw) => (a.length === 1 && hasTopLevelComparison(raw) && !/^\s*DISTINCT\b/i.test(raw) ? `SUM(CASE WHEN ${raw} THEN 1 ELSE 0 END)` : null));
    R("MAX", (a, raw) => (a.length === 1 && hasTopLevelComparison(raw) ? `MAX(CASE WHEN ${raw} THEN 1 ELSE 0 END)` : null));
    R("MIN", (a, raw) => (a.length === 1 && hasTopLevelComparison(raw) ? `MIN(CASE WHEN ${raw} THEN 1 ELSE 0 END)` : null));
    t = t.replace(/\bWHEN\s+((?:(?!\bTHEN\b)[\s\S])+?)\s+THEN\b/gi, (full, cond) => { if (/\bCASE\b/i.test(cond)) return full; const b = boolify(cond); return b === cond ? full : `WHEN ${b} THEN`; });

    // --- MATCH(...) AGAINST (? [IN BOOLEAN MODE]) -> full text search (GIN index created by migrator)
    const trailingAs = (text, idx) => /^\s*AS\b/i.test(text.slice(idx));
    let matchGuard = 0, mm;
    const matchRe = new RegExp(`MATCH\\s*\\(([^)]*)\\)\\s*AGAINST\\s*\\(\\s*(${P})(?:\\s+IN\\s+(?:BOOLEAN|NATURAL LANGUAGE)\\s+MODE)?\\s*\\)`, "i");
    while ((mm = matchRe.exec(t)) && matchGuard++ < 20) {
        const cols = mm[1].split(",").map((c) => `coalesce(${c.trim()}::text, '')`).join(" || ' ' || ");
        const vec = `to_tsvector('simple', ${cols})`;
        const pIdx = Number(mm[2].replace(/[^\d]/g, ""));
        info.tsParams.add(pIdx);
        const q = `to_tsquery('simple', ${mm[2]})`;
        const asRelevance = trailingAs(t, mm.index + mm[0].length);
        const rep = asRelevance ? `ts_rank(${vec}, ${q})` : `(${vec} @@ ${q})`;
        t = t.slice(0, mm.index) + rep + t.slice(mm.index + mm[0].length);
    }

    t = unprotect(t);
    // quote camelCase aliases so PostgreSQL does not fold them to lower case
    t = t.replace(/\bAS\s+([A-Za-z_]\w*)\b/g, (full, alias) => (/[A-Z]/.test(alias) && !/^(BIGINT|TEXT|TIMESTAMPTZ|DOUBLE|NUMERIC|DECIMAL|DATE|TIME|INTEGER|INT|BOOLEAN|JSONB?|VARCHAR|CHAR|REAL|SMALLINT|UNSIGNED|SIGNED)$/i.test(alias) ? `AS "${alias}"` : full));

    // --- statement specific --------------------------------------------------------------
    if (verb === "INSERT" || verb === "REPLACE") {
        info.kind = "insert";
        let ignore = false;
        t = t.replace(/^INSERT\s+IGNORE\s+INTO/i, () => { ignore = true; return "INSERT INTO"; });
        const hm = t.match(/^INSERT\s+INTO\s+("?[\w]+"?)\s*(\(([^)]*)\))?/i);
        const table = hm ? hm[1].replace(/"/g, "") : null;
        const cols = hm && hm[3] ? hm[3].split(",").map((c) => c.trim().replace(/"/g, "")) : null;
        let returningCol = null;
        const dup = t.match(/\bON DUPLICATE KEY UPDATE\b([\s\S]*)$/i);
        let onDuplicate = false;
        if (dup) {
            onDuplicate = true;
            let sets = dup[1];
            // col = LAST_INSERT_ID(expr)  ->  col = expr   (+ RETURNING col, see pool.js)
            sets = sets.replace(/("?\w+"?)\s*=\s*LAST_INSERT_ID\s*\(/gi, (_, col) => { returningCol = returningCol || col.replace(/"/g, ""); return `${col} = (`; });
            t = t.slice(0, dup.index) + ` ON CONFLICT /*TARGET*/ DO UPDATE SET ${sets.trim()}`;
        }
        t = t.replace(/\bLAST_INSERT_ID\s*\(\s*([^)]*)\)/gi, "($1)");   // inside VALUES(...)
        if (ignore) t += " ON CONFLICT DO NOTHING";
        t += " /*RETURNING*/";
        info.insert = { table, cols, ignore, onDuplicate, returningCol };
    } else if (verb === "UPDATE") {
        info.kind = "update";
        info.updateTable = (t.match(/^UPDATE\s+"?(\w+)"?/i) || [])[1] || null;
    } else if (verb === "DELETE") {
        info.kind = "delete";
        if (/^DELETE\s+\w+\s+FROM\b/i.test(t) || (/^DELETE\s+FROM\b/i.test(t) && findTopLevel(t, /\bJOIN\b/i) >= 0)) {
            const err = new Error("Multi-table DELETE is not portable; rewrite it with a subquery");
            err.code = "NX_UNSUPPORTED_SQL";
            throw err;
        }
    } else if (verb === "SELECT" || verb === "WITH" || verb === "(") info.kind = "select";

    t = t.replace(new RegExp(P, "g"), (m) => `@@P${m.replace(/[^\d]/g, "")}@@`);
    return { text: unmask(t, lits), ...info };
}
function unmaskOne(s, lits) { return unmask(s, lits); }

// ---------------------------------------------------------- param binding
// MySQL search syntax (+word* -word "phrase") -> to_tsquery text ("word:* & other:*")
function toTsQuery(input) {
    const words = String(input == null ? "" : input).toLowerCase().replace(/["+\-~<>()@]/g, " ").split(/\s+/).filter(Boolean);
    const parts = words.map((w) => {
        const prefix = w.endsWith("*");
        const clean = w.replace(/[^\p{L}\p{N}_]/gu, "");
        return clean ? (prefix ? `${clean}:*` : clean) : null;
    }).filter(Boolean);
    return parts.length ? parts.join(" & ") : "nxnomatchtoken";
}
const isPlainObject = (v) => v && typeof v === "object" && !(v instanceof Date) && !Buffer.isBuffer(v) && !Array.isArray(v);

// Turns @@P<i>@@ markers into $n and builds the values array (arrays are expanded like mysql2 does).
function bindParams(text, params, tsParams = new Set()) {
    const present = [...new Set([...text.matchAll(/@@P(\d+)@@/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
    const values = [];
    const repl = new Map();
    const conv = (v, i) => {
        if (v === undefined) return null;
        if (typeof v === "boolean") return v ? 1 : 0;
        if (tsParams.has(i)) return toTsQuery(v);
        if (isPlainObject(v)) return JSON.stringify(v);
        return v;
    };
    const add = (v, i) => { values.push(conv(v, i)); return `$${values.length}`; };
    for (const i of present) {
        const v = params[i];
        if (Array.isArray(v)) {
            if (v.length && v.every(Array.isArray)) repl.set(i, v.map((row) => `(${row.map((x) => add(x, i)).join(", ")})`).join(", "));
            else repl.set(i, v.length ? v.map((x) => add(x, i)).join(", ") : "NULL");
        } else repl.set(i, add(v, i));
    }
    return { text: text.replace(/@@P(\d+)@@/g, (_, i) => repl.get(Number(i))), values };
}

module.exports = { translate, bindParams, toTsQuery, splitArgs, mask, unmask };
