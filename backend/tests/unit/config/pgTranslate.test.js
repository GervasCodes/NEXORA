// MySQL -> PostgreSQL translation used when DB_CLIENT=postgres (src/config/pgCompat).
const { translate, bindParams, toTsQuery } = require("../../../src/config/pgCompat/translate");

const sqlOf = (sql, params = []) => {
    const t = translate(sql);
    return bindParams(t.text, params, t.tsParams).text.replace(/\s+/g, " ").trim();
};

describe("pgCompat translate()", () => {
    it("numbers placeholders, quotes backticks and expands IN (?) arrays", () => {
        expect(sqlOf("SELECT `id` FROM users WHERE id IN (?) AND role = ?", [[1, 2, 3], "buyer"]))
            .toBe('SELECT "id" FROM users WHERE id IN ($1, $2, $3) AND role = $4');
    });

    it("expands bulk VALUES ? into row tuples", () => {
        const t = translate("INSERT INTO t (a, b) VALUES ?");
        expect(bindParams(t.text, [[[1, 2], [3, 4]]]).text).toContain("VALUES ($1, $2), ($3, $4)");
    });

    it("never touches ? or keywords inside string literals", () => {
        const out = sqlOf("SELECT 'a ? b TRUE' AS x, flag = TRUE FROM t WHERE c = ?", [5]);
        expect(out).toBe("SELECT 'a ? b TRUE' AS x, flag = 1 FROM t WHERE c = $1");
    });

    it("converts MySQL booleans to 0/1 so smallint flag columns keep working", () => {
        const { values } = bindParams(translate("UPDATE t SET a = ?").text, [true]);
        expect(values).toEqual([1]);
    });

    it("INSERT IGNORE -> ON CONFLICT DO NOTHING", () => {
        const t = translate("INSERT IGNORE INTO t (a) VALUES (?)");
        expect(t.insert.ignore).toBe(true);
        expect(t.text).toContain("ON CONFLICT DO NOTHING");
    });

    it("ON DUPLICATE KEY UPDATE -> ON CONFLICT with EXCLUDED and qualified columns", () => {
        const t = translate("INSERT INTO c (user_id, qty) VALUES (?, ?) ON DUPLICATE KEY UPDATE qty = qty + VALUES(qty), hits = IF(hits > 3, 1, 2)");
        expect(t.insert.onDuplicate).toBe(true);
        expect(t.text).toContain("ON CONFLICT /*TARGET*/ DO UPDATE SET");
        expect(t.text).toContain("EXCLUDED.qty");
        expect(t.text).toContain("@@C:qty@@");
    });

    it("LAST_INSERT_ID(expr) in an upsert becomes a RETURNING column", () => {
        const t = translate("INSERT INTO s (k, v) VALUES (?, LAST_INSERT_ID(1)) ON DUPLICATE KEY UPDATE v = LAST_INSERT_ID(v + 1)");
        expect(t.insert.returningCol).toBe("v");
    });

    it("rewrites INTERVAL, DATE_ADD/SUB, TIMESTAMPDIFF, DATE_FORMAT", () => {
        expect(sqlOf("SELECT NOW() - INTERVAL 30 MINUTE, DATE_SUB(?, INTERVAL ? DAY)", ["2026-01-01", 7]))
            .toBe("SELECT now() - INTERVAL '30 minute', ($1::timestamptz - (($2)::numeric * INTERVAL '1 day'))");
        expect(sqlOf("SELECT TIMESTAMPDIFF(MINUTE, a, b), DATE_FORMAT(c, '%Y-%m-%d')"))
            .toBe("SELECT FLOOR(EXTRACT(EPOCH FROM (b - a)) / 60)::bigint, to_char(c, 'YYYY-MM-DD')");
    });

    it("INTERVAL accepts function calls and CASE as the amount", () => {
        expect(sqlOf("SELECT 1 WHERE d <= NOW() - INTERVAL GREATEST(?, 2) DAY", [3])).toContain("GREATEST($1::numeric, 2)");
        expect(sqlOf("SELECT 1 WHERE d < NOW() - INTERVAL CASE WHEN a THEN ? ELSE ? END MINUTE", [1, 2])).toContain("* INTERVAL '1 minute'");
    });

    it("LIKE becomes ILIKE (MySQL comparisons were case-insensitive)", () => {
        expect(sqlOf("SELECT 1 FROM t WHERE a LIKE ? AND b NOT LIKE ?", ["x%", "y%"])).toBe("SELECT 1 FROM t WHERE a ILIKE $1 AND b NOT ILIKE $2");
    });

    it("IF() and bare 0/1 columns used as conditions become boolean CASE", () => {
        expect(sqlOf("SELECT IF(is_active, 1, 0) AS a, SUM(CASE WHEN x.flag AND NOT y.done THEN 1 ELSE 0 END) FROM t"))
            .toContain("CASE WHEN (is_active <> 0) THEN 1 ELSE 0 END");
        expect(sqlOf("SELECT SUM(CASE WHEN x.flag AND NOT y.done THEN 1 ELSE 0 END) FROM t")).toContain("(x.flag <> 0) AND NOT (y.done <> 0)");
    });

    it("SUM/MAX over a boolean expression counts rows instead of failing", () => {
        expect(sqlOf("SELECT SUM(a = 1), MAX(b IS NOT NULL) FROM t")).toBe("SELECT SUM(CASE WHEN a = 1 THEN 1 ELSE 0 END), MAX(CASE WHEN b IS NOT NULL THEN 1 ELSE 0 END) FROM t");
    });

    it("UPDATE ... JOIN and qualified SET targets", () => {
        expect(sqlOf("UPDATE seller_profiles sp JOIN users u ON u.id = sp.user_id SET sp.is_verified = ? WHERE sp.user_id = ?", [1, 2]))
            .toBe("UPDATE seller_profiles sp SET is_verified = $1 FROM users u WHERE (u.id = sp.user_id) AND (sp.user_id = $2)");
    });

    it("boolean expression assigned to a 0/1 column", () => {
        expect(sqlOf("UPDATE t SET is_primary = (id = ?) WHERE product_id = ?", [1, 2])).toContain("is_primary = CASE WHEN id = $1 THEN 1 ELSE 0 END");
    });

    it("UPDATE ... ORDER BY ... LIMIT goes through ctid", () => {
        expect(sqlOf("UPDATE m SET a = ? WHERE c = ? ORDER BY id DESC LIMIT 1", [1, 2])).toContain("WHERE ctid IN (SELECT ctid FROM m WHERE c = $2 ORDER BY id DESC LIMIT 1)");
    });

    it("MATCH ... AGAINST becomes tsvector search and the search string is converted", () => {
        const t = translate("SELECT MATCH(name, brand) AGAINST(? IN BOOLEAN MODE) AS rel FROM p WHERE MATCH(name, brand) AGAINST(? IN BOOLEAN MODE)");
        expect(t.text).toContain("ts_rank(to_tsvector('simple'");
        expect(t.text).toContain("@@ to_tsquery('simple'");
        expect(bindParams(t.text, ["+viatu* +gala*", "+viatu*"], t.tsParams).values).toEqual(["viatu:* & gala:*", "viatu:*"]);
        expect(toTsQuery("")).toBe("nxnomatchtoken");
    });

    it("keeps camelCase aliases and types CONCAT parameters", () => {
        expect(sqlOf("SELECT COUNT(*) AS totalCount, CONCAT('%', ?, '%') AS x FROM t", ["a"])).toBe("SELECT COUNT(*) AS \"totalCount\", CONCAT('%', $1::text, '%') AS x FROM t");
    });

    it("refuses multi-table DELETE instead of silently misbehaving", () => {
        expect(() => translate("DELETE a FROM a JOIN b ON b.id = a.b_id")).toThrow(/Multi-table DELETE/);
        expect(() => translate("DELETE FROM a WHERE id IN (SELECT x.id FROM x JOIN y ON y.id = x.y_id)")).not.toThrow();
    });

    it("leaves transaction control alone and answers LAST_INSERT_ID() from the connection", () => {
        expect(translate("ROLLBACK TO SAVEPOINT s1").text).toBe("ROLLBACK TO SAVEPOINT s1");
        expect(translate("ROLLBACK").kind).toBe("rollback");
        expect(translate("SELECT LAST_INSERT_ID() AS n").lastInsertIdQuery).toBe(true);
    });
});
