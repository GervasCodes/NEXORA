const db = require("../../config/db");
const otp = require("../otp/otp.service");
const audit = require("../audit/audit.service");
const { normalizePhone } = require("../../utils/phoneNumber");

const PREFIXES = { mpesa: ["74", "75", "76"], mixx: ["65", "67", "71", "77"], airtel: ["68", "69", "78"], halopesa: ["61", "62"] };
const network = (p) => (p.startsWith("+255") && Object.keys(PREFIXES).find((n) => PREFIXES[n].includes(p.slice(4, 6)))) || null;
const mask = (p) => `${p.slice(0, 4)} ${p[4]}** *** ${p.slice(-3)}`;
const USABLE = "user_id = ? AND deleted_at IS NULL AND (verified_at IS NOT NULL OR source <> 'user')";

const find = async (userId, id) => {
    const [rows] = await db.query("SELECT * FROM user_payment_numbers WHERE id = ? AND user_id = ? AND deleted_at IS NULL", [id, userId]);
    if (!rows[0]) throw new Error("Payment number not found");
    return rows[0];
};
const log = (userId, eventType, id) => audit.log({ userId, eventType, description: eventType, metadata: { paymentNumberId: id } });

exports.list = async (userId) => {
    const [rows] = await db.query(`SELECT * FROM user_payment_numbers WHERE ${USABLE} ORDER BY is_default DESC, last_used_at DESC, id`, [userId]);
    return rows.map((r) => ({ id: r.id, masked: mask(r.phone), label: r.label, network: r.network || network(r.phone), isDefault: Boolean(r.is_default), verified: Boolean(r.verified_at) }));
};

exports.requestCode = async (userId, rawPhone, label) => {
    const phone = normalizePhone(rawPhone);
    if (!phone) throw new Error("Please enter a valid phone number");
    const [[user]] = await db.query("SELECT id, email, first_name, last_name, language FROM users WHERE id = ?", [userId]);
    await db.query(
        `INSERT INTO user_payment_numbers (user_id, phone, label, network) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE label = VALUES(label), verified_at = IF(deleted_at IS NULL, verified_at, NULL),
         source = IF(deleted_at IS NULL, source, 'user'), deleted_at = NULL`,
        [userId, phone, String(label || "").slice(0, 40) || null, network(phone)]
    );
    const [[row]] = await db.query("SELECT id FROM user_payment_numbers WHERE user_id = ? AND phone = ?", [userId, phone]);
    const sent = await otp.requestOtp({ ...user, phone }, "payment_number", { channel: "sms" });
    if (!sent.delivered) throw new Error("We could not send an SMS code. You can still pay with this number once.");
    // The code is bound to this row only, so it cannot verify a different number.
    await db.query("UPDATE user_payment_numbers SET code_pending = (id = ?) WHERE user_id = ?", [row.id, userId]);
    return { id: row.id, expiresInSeconds: sent.expiresInSeconds };
};

exports.verify = async (userId, id, code) => {
    const row = await find(userId, id);
    if (!row.code_pending) throw new Error("Request a new code for this number");
    await otp.verifyOtp(userId, "payment_number", code);
    await db.query("UPDATE user_payment_numbers SET verified_at = NOW(), code_pending = 0 WHERE id = ? AND user_id = ?", [row.id, userId]);
    log(userId, "payment_number_added", row.id);
};

exports.setDefault = async (userId, id) => {
    const row = await find(userId, id);
    if (!row.verified_at && row.source === "user") throw new Error("Verify this number first");
    await db.query("UPDATE user_payment_numbers SET is_default = (id = ?) WHERE user_id = ?", [row.id, userId]);
    log(userId, "payment_number_default", row.id);
};

exports.remove = async (userId, id) => {
    const row = await find(userId, id);
    await db.query("UPDATE user_payment_numbers SET deleted_at = NOW(), is_default = 0, code_pending = 0 WHERE id = ? AND user_id = ?", [row.id, userId]);
    log(userId, "payment_number_removed", row.id);
};

// The number to charge: an owned saved number, a one-off number, or the fallback.
exports.resolve = async (userId, { paymentNumberId, phone } = {}, fallback) => {
    if (paymentNumberId) {
        const row = await find(userId, paymentNumberId);
        if (!row.verified_at && row.source === "user") throw new Error("Verify this number first");
        await db.query("UPDATE user_payment_numbers SET last_used_at = NOW() WHERE id = ?", [row.id]);
        return row.phone;
    }
    if (!phone) return fallback;
    const normalized = normalizePhone(phone);
    if (!normalized) throw new Error("Please enter a valid phone number");
    return normalized;
};
