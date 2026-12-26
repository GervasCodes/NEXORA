// Builds a PostgreSQL pool from the SAME environment variables the MySQL pool uses
// (DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME, DB_SSL*, DB_POOL_CONNECTION_LIMIT ...),
// so moving an environment to PostgreSQL only means: set DB_CLIENT=postgres and point
// the DB_* variables at the PostgreSQL service.
"use strict";
const fs = require("fs");
const { createPgPool } = require("./pool");

function sslFromEnv(prefix) {
    const p = prefix;
    if (process.env[`${p}_SSL_CA_PATH`]) return { ca: fs.readFileSync(process.env[`${p}_SSL_CA_PATH`]).toString() };
    if (process.env[`${p}_SSL_CA`]) return { ca: process.env[`${p}_SSL_CA`].replace(/\\n/g, "\n") };
    if (process.env[`${p}_SSL`] === "true" || (p !== "DB" && process.env.DB_SSL === "true")) {
        const flag = process.env[`${p}_SSL_REJECT_UNAUTHORIZED`] ?? process.env.DB_SSL_REJECT_UNAUTHORIZED;
        return { rejectUnauthorized: flag === "true" };
    }
    return undefined;
}

function poolFromEnv({ prefix = "DB", limitVar = "DB_POOL_CONNECTION_LIMIT", defaultLimit, withGuards = true } = {}) {
    return createPgPool({
        host: process.env[`${prefix}_HOST`],
        port: process.env[`${prefix}_PORT`] || (prefix !== "DB" ? process.env.DB_PORT : undefined),
        user: process.env[`${prefix}_USER`] || process.env.DB_USER,
        password: process.env[`${prefix}_PASSWORD`] || process.env.DB_PASSWORD,
        database: process.env[`${prefix}_NAME`] || process.env.DB_NAME,
        ssl: sslFromEnv(prefix),
        // Small managed plans allow very few connections (Aiven free: 20). Extra queries
        // wait in the pool instead of failing with "too many connections".
        max: parseInt(process.env[limitVar], 10) || defaultLimit || (limitVar === "DB_LOCK_POOL_LIMIT" ? 3 : 8),
        connectionTimeoutMillis: parseInt(process.env.DB_CONNECT_TIMEOUT_MS, 10) || 10000,
        statementTimeoutMs: withGuards ? parseInt(process.env.DB_MAX_EXECUTION_MS, 10) || 30000 : 0,
        lockTimeoutS: withGuards ? parseInt(process.env.DB_LOCK_WAIT_TIMEOUT_S, 10) || 20 : 0,
        statementSavepoints: process.env.DB_PG_STATEMENT_SAVEPOINTS !== "false"
    });
}
module.exports = { poolFromEnv };
