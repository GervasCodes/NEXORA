// Encryption at rest for chat message text: AES-256-GCM with a key that lives only in the server
// environment (MESSAGE_ENCRYPTION_KEY), never in the database. A stolen database or backup shows
// ciphertext. This is NOT end-to-end: the server can decrypt, which is what keeps search, abuse
// reports and dispute handling working.
const crypto = require("crypto");

const PREFIX = "enc:v1:";
const UNREADABLE = "[This message cannot be decrypted]";

// Exactly 32 bytes, given as 64 hex characters or base64.
const parseKey = (raw) => {
    const value = String(raw || "").trim();
    if (!value) return null;
    const key = /^[0-9a-fA-F]{64}$/.test(value) ? Buffer.from(value, "hex") : Buffer.from(value, "base64");
    if (key.length !== 32) throw new Error("MESSAGE_ENCRYPTION_KEY must be 32 bytes (64 hex characters or base64)");
    return key;
};

const currentKey = () => parseKey(process.env.MESSAGE_ENCRYPTION_KEY);

const isEncrypted = (value) => typeof value === "string" && value.startsWith(PREFIX);

// Empty text stays empty (attachment-only messages). Without a key (local development) text is stored as is.
const encryptText = (text) => {
    const key = currentKey();
    if (!key || !text) return text;
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const data = Buffer.concat([cipher.update(String(text), "utf8"), cipher.final()]);
    return PREFIX + [iv, cipher.getAuthTag(), data].map((part) => part.toString("base64")).join(":");
};

// Rows written before encryption was switched on have no prefix and are returned unchanged.
const decryptText = (value) => {
    if (!isEncrypted(value)) return value;
    try {
        const [iv, tag, data] = value.slice(PREFIX.length).split(":").map((part) => Buffer.from(part, "base64"));
        const decipher = crypto.createDecipheriv("aes-256-gcm", currentKey(), iv, { authTagLength: 16 });
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
    } catch {
        return UNREADABLE;
    }
};

module.exports = { encryptText, decryptText, isEncrypted, parseKey, UNREADABLE };
