#!/usr/bin/env node
// Imports a PostgreSQL dump (made with --inserts) into an EMPTY database,
// using the DB_* settings in backend/.env. No psql needed.
//   node postgres/import-dump.js nexora_postgres.sql
const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", "..", "backend", ".env") });
const { Client } = require("pg");

const ssl = () => {
    if (process.env.DB_SSL_CA) return { ca: process.env.DB_SSL_CA.replace(/\\n/g, "\n") };
    if (process.env.DB_SSL === "true") return { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED === "true" };
    return false;
};

async function main() {
    const file = process.argv[2];
    if (!file) throw new Error("Usage: node postgres/import-dump.js <dump.sql>");
    const sql = fs.readFileSync(file, "utf8");
    const client = new Client({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT) || 5432, user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME, ssl: ssl() });
    await client.connect();
    try {
        const count = "SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public'";
        if ((await client.query(count)).rows[0].n > 0) throw new Error("The database is not empty. Nothing was imported.");
        console.log(`Importing into ${process.env.DB_NAME} at ${process.env.DB_HOST} ... this can take a few minutes.`);
        // One query message = one transaction: it all goes in, or nothing does.
        await client.query(sql);
        console.log(`OK - import finished, ${(await client.query(count)).rows[0].n} tables.`);
    } finally {
        await client.end();
    }
}

main().catch((err) => {
    console.error(`Import failed: ${err.message}`);
    process.exit(1);
});
