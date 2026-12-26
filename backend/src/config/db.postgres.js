// PostgreSQL pool (selected by DB_CLIENT=postgres, see db.js). Same DB_* env variables as MySQL.
require("dotenv").config();
const logger = require("../utils/logger").child({ module: "db-pool" });
const Sentry = require("./sentry");
const { poolFromEnv } = require("./pgCompat/fromEnv");

const pgPool = poolFromEnv({});
pgPool.on("error", (error) => {
    logger.error({ err: error }, "db pool error");
    Sentry.captureException(error, { tags: { area: "db-pool" } });
});
// Separate pool for advisory locks (same reason as the MySQL lockPool).
const pgLockPool = poolFromEnv({ limitVar: "DB_LOCK_POOL_LIMIT", withGuards: false });
pgLockPool.on("error", (error) => logger.error({ err: error }, "db lock pool error"));

module.exports = pgPool;
module.exports.lockPool = pgLockPool;
module.exports.dialect = "postgres";
logger.info("database engine: PostgreSQL");
