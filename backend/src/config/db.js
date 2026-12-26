// Database entry point. Every module requires this file and gets a mysql2-style pool
// (`db.query`, `db.getConnection`, `.lockPool`, `.dialect`).
//
//   DB_CLIENT unset / "mysql"  -> MySQL pool         (config/db.mysql.js, the original code)
//   DB_CLIENT=postgres         -> PostgreSQL pool    (config/db.postgres.js via config/pgCompat)
//
// Switching engines (or rolling back) is therefore only an environment-variable change.
const engine = (process.env.DB_CLIENT || "mysql").toLowerCase();
if (engine !== "mysql" && engine !== "postgres") {
    throw new Error(`Unsupported DB_CLIENT "${process.env.DB_CLIENT}" (use "mysql" or "postgres")`);
}
module.exports = engine === "postgres" ? require("./db.postgres") : require("./db.mysql");
