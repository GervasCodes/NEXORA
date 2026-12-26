#!/usr/bin/env node
// One-off, safe to re-run: encrypts chat messages written before encryption was switched on, and
// removes message text that older notifications copied. Run from backend/ with the same
// environment as the server:   node scripts/encryptMessages.js
require("dotenv").config();
const db = require("../src/config/db");
const { encryptText, isEncrypted, parseKey } = require("../src/utils/messageCrypto");

(async () => {
    if (!parseKey(process.env.MESSAGE_ENCRYPTION_KEY)) throw new Error("Set MESSAGE_ENCRYPTION_KEY first");
    let lastId = 0;
    let count = 0;
    for (;;) {
        const [rows] = await db.query("SELECT id, message FROM messages WHERE id > ? ORDER BY id LIMIT 500", [lastId]);
        if (rows.length === 0) break;
        for (const row of rows) {
            lastId = row.id;
            if (!row.message || isEncrypted(row.message)) continue;
            await db.query("UPDATE messages SET message = ? WHERE id = ?", [encryptText(row.message), row.id]);
            count += 1;
        }
    }
    const [result] = await db.query("UPDATE notifications SET message = 'You have a new message' WHERE type = 'message'");
    console.log(`Encrypted ${count} message(s); cleared text from ${result.affectedRows} notification(s).`);
    process.exit(0);
})().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
