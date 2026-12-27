const db = require("../../config/db");

const COLUMNS = "p.id, p.seller_id, p.title, p.description, p.media_type, p.media_url, p.link_url, p.created_at";

exports.findBySeller = async (sellerId) => {
    const [rows] = await db.query(
        `SELECT ${COLUMNS} FROM portfolio_items p WHERE p.seller_id = ? ORDER BY p.created_at DESC, p.id DESC`,
        [sellerId]
    );
    return rows;
};

// Public view: only sellers whose account is approved.
exports.findPublicBySeller = async (sellerId) => {
    const [rows] = await db.query(
        `SELECT ${COLUMNS} FROM portfolio_items p
        JOIN users u ON u.id = p.seller_id
        WHERE p.seller_id = ? AND u.account_verification_status = 'approved'
        ORDER BY p.created_at DESC, p.id DESC`,
        [sellerId]
    );
    return rows;
};

exports.countBySeller = async (sellerId) => {
    const [rows] = await db.query("SELECT COUNT(*) AS total FROM portfolio_items WHERE seller_id = ?", [sellerId]);
    return Number(rows[0].total);
};

exports.create = async ({ sellerId, title, description, mediaType, mediaUrl, linkUrl }) => {
    const [result] = await db.query(
        `INSERT INTO portfolio_items (seller_id, title, description, media_type, media_url, link_url)
        VALUES (?, ?, ?, ?, ?, ?)`,
        [sellerId, title, description, mediaType, mediaUrl, linkUrl]
    );
    return result.insertId;
};

exports.findOwned = async (id, sellerId) => {
    const [rows] = await db.query(
        `SELECT ${COLUMNS} FROM portfolio_items p WHERE p.id = ? AND p.seller_id = ?`,
        [id, sellerId]
    );
    return rows[0];
};

exports.remove = async (id) => {
    await db.query("DELETE FROM portfolio_items WHERE id = ?", [id]);
};
