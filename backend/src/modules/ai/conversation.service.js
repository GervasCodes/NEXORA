const db = require("../../config/db");

const redact = (s) => String(s).replace(/\+?\d(?:[ -]?\d){8,}/g, "[number removed]").slice(0, 8000);

// Retention is off unless AI_CHAT_RETENTION_DAYS is a positive number.
const purge = async (userId) => {
    const days = Number(process.env.AI_CHAT_RETENTION_DAYS);
    if (days > 0) await db.query("DELETE FROM ai_conversations WHERE user_id = ? AND updated_at < NOW() - INTERVAL ? DAY", [userId, Math.floor(days)]);
};

const owned = async (userId, id) => {
    await purge(userId);
    const [rows] = await db.query("SELECT id, title FROM ai_conversations WHERE id = ? AND user_id = ?", [id, userId]);
    return rows[0] || null;
};
const required = async (userId, id) => {
    const row = await owned(userId, id);
    if (!row) throw new Error("Conversation not found");
    return row;
};
const messages = async (id, limit) => {
    const [rows] = await db.query("SELECT role, content FROM ai_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT ?", [id, limit]);
    return rows.reverse();
};

exports.owned = owned;
// Long chats: a short digest of earlier questions plus the latest 11 messages.
exports.history = async (id) => {
    const all = await messages(id, 60);
    if (all.length <= 12) return all;
    const earlier = all.slice(0, -11).filter((m) => m.role === "user").map((m) => m.content.slice(0, 80)).join("; ");
    return [{ role: "user", content: `(Earlier in this chat I asked: ${earlier.slice(-600)})` }, ...all.slice(-11)];
};
exports.redact = redact;
exports.firstName = async (userId) => {
    const [rows] = await db.query("SELECT first_name FROM users WHERE id = ?", [userId]);
    const name = String(rows[0]?.first_name || "").trim();
    return /^[\p{L}' -]{1,30}$/u.test(name) ? name : null;
};
exports.list = async (userId) => {
    await purge(userId);
    const [rows] = await db.query("SELECT id, title, updated_at FROM ai_conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 50", [userId]);
    return rows;
};
exports.get = async (userId, id) => ({ ...(await required(userId, id)), messages: await messages(Number(id), 200) });
exports.rename = async (userId, id, title) => {
    const clean = redact(title || "").trim().slice(0, 80);
    if (!clean) throw new Error("Title is required");
    await required(userId, id);
    await db.query("UPDATE ai_conversations SET title = ? WHERE id = ? AND user_id = ?", [clean, id, userId]);
};
exports.remove = async (userId, id) => {
    await required(userId, id);
    await db.query("DELETE FROM ai_conversations WHERE id = ? AND user_id = ?", [id, userId]);
};
exports.removeAll = async (userId) => {
    await db.query("DELETE FROM ai_conversations WHERE user_id = ?", [userId]);
};
exports.save = async (userId, id, question, reply) => {
    let conversationId = id;
    if (!conversationId) {
        const [result] = await db.query("INSERT INTO ai_conversations (user_id, title) VALUES (?, ?)", [userId, redact(question).slice(0, 60)]);
        conversationId = result.insertId;
    }
    await db.query("INSERT INTO ai_messages (conversation_id, role, content) VALUES (?, 'user', ?), (?, 'assistant', ?)",
        [conversationId, redact(question), conversationId, redact(reply)]);
    await db.query("UPDATE ai_conversations SET updated_at = NOW() WHERE id = ?", [conversationId]);
    return conversationId;
};
exports.extendLast = (id, more) => db.query(
    "UPDATE ai_messages SET content = CONCAT(content, ' ', ?) WHERE conversation_id = ? AND role = 'assistant' ORDER BY id DESC LIMIT 1",
    [redact(more), id]
);
