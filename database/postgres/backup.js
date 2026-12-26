#!/usr/bin/env node
/**
 * NEXORA PostgreSQL backup (counterpart of database/backup.js, which uses mysqldump).
 * Needs `pg_dump` on the machine. Writes a compressed custom-format dump (restore with pg_restore).
 *   node postgres/backup.js [--out <dir>]
 * Aiven PostgreSQL also takes automatic daily backups with point-in-time recovery - this script is the
 * extra copy you keep somewhere else.
 */
const path = require("path");
const fs = require("fs");
const { spawnSync } = require("child_process");
require("dotenv").config({ path: path.join(__dirname, "..", "..", "backend", ".env") });

const i = process.argv.indexOf("--out");
const outDir = i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : path.join(__dirname, "..", "backups");
const { DB_HOST, DB_PORT = "5432", DB_USER, DB_PASSWORD, DB_NAME, DB_SSL } = process.env;
if (!DB_HOST || !DB_USER || !DB_NAME) { console.error("Missing DB_HOST / DB_USER / DB_NAME"); process.exit(1); }
fs.mkdirSync(outDir, { recursive: true });
const file = path.join(outDir, `nexora_${DB_NAME}_${new Date().toISOString().replace(/[:.]/g, "-")}.dump`);
console.log(`Backing up "${DB_NAME}" from ${DB_HOST} -> ${file}`);
const r = spawnSync("pg_dump", ["-h", DB_HOST, "-p", DB_PORT, "-U", DB_USER, "-d", DB_NAME, "-Fc", "-Z", "9", "-f", file], {
    stdio: "inherit", env: { ...process.env, PGPASSWORD: DB_PASSWORD, PGSSLMODE: DB_SSL === "true" ? "require" : "prefer" }
});
if (r.status !== 0) { console.error("pg_dump failed (is it installed?)"); process.exit(r.status || 1); }
console.log(`Done. Restore with: pg_restore -h HOST -U USER -d DBNAME --clean --if-exists ${file}`);
