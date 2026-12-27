const db = require("../../config/db");
const { encryptText, decryptText } = require("../../utils/messageCrypto");

// otherRole is 'seller' or 'delivery_agent' - determines which column holds
// the non-buyer participant, and which context column (product vs order) applies.
const otherColumn = (otherRole) => (otherRole === "delivery_agent" ? "delivery_agent_id" : "seller_id");
const contextColumn = (otherRole) => (otherRole === "delivery_agent" ? "order_id" : "product_id");

// Which "cleared_at" column belongs to a given user in a conversation they
// participate in (as buyer / seller / delivery agent).
const clearedColumnFor = (conversation, userId) => {
    if (conversation.buyer_id === userId) return "buyer_cleared_at";
    if (conversation.seller_id === userId) return "seller_cleared_at";
    if (conversation.delivery_agent_id === userId) return "agent_cleared_at";
    return null;
};
exports.clearedColumnFor = clearedColumnFor;

// Which "deleted_at" column belongs to a given user in a conversation they
// participate in. Used for "delete chat" - removes the thread from that
// user's Messages list (distinct from clearedColumnFor, which only hides
// message history but keeps the thread listed).
const deletedColumnFor = (conversation, userId) => {
    if (conversation.buyer_id === userId) return "buyer_deleted_at";
    if (conversation.seller_id === userId) return "seller_deleted_at";
    if (conversation.delivery_agent_id === userId) return "agent_deleted_at";
    return null;
};
exports.deletedColumnFor = deletedColumnFor;

// (UI/UX remediation) - same per-participant column pattern as
// clearedColumnFor/deletedColumnFor above (see migration 098's comment).
const mutedColumnFor = (conversation, userId) => {
    if (conversation.buyer_id === userId) return "buyer_muted_at";
    if (conversation.seller_id === userId) return "seller_muted_at";
    if (conversation.delivery_agent_id === userId) return "agent_muted_at";
    return null;
};
exports.mutedColumnFor = mutedColumnFor;

const archivedColumnFor = (conversation, userId) => {
    if (conversation.buyer_id === userId) return "buyer_archived_at";
    if (conversation.seller_id === userId) return "seller_archived_at";
    if (conversation.delivery_agent_id === userId) return "agent_archived_at";
    return null;
};
exports.archivedColumnFor = archivedColumnFor;

// Defence in depth: the column is interpolated, so it must be one of these
// even if a future caller passes something else.
const TIMESTAMP_COLUMNS = new Set([
    "buyer_muted_at", "seller_muted_at", "agent_muted_at",
    "buyer_archived_at", "seller_archived_at", "agent_archived_at"
]);

exports.setColumnTimestamp = async (conversationId, column, active) => {
    if (!TIMESTAMP_COLUMNS.has(column)) throw new Error("Invalid conversation column");
    // Column name is only ever one of the fixed set returned by
    // mutedColumnFor/archivedColumnFor above (never user input), so
    // interpolating it directly is safe - same approach
    // clearedColumnFor's own callers already use elsewhere in this file.
    await db.query(
        `UPDATE conversations SET ${column} = ? WHERE id = ?`,
        [active ? new Date() : null, conversationId]
    );
};

exports.findUserRole = async (userId) => {
    const [rows] = await db.query("SELECT role FROM users WHERE id = ?", [userId]);
    return rows[0]?.role;
};

// Sender's display name for message notification content (Phase 6,
// UI/UX remediation) - sendMessage previously had no reason to know
// anything about the sender beyond their id, so the notification it
// raised for the other participant(s) could only ever say "New message"
// with no indication of who from.
exports.findUserFullName = async (userId) => {
    const [rows] = await db.query(
        "SELECT first_name, last_name FROM users WHERE id = ?",
        [userId]
    );
    return rows[0] || null;
};

exports.findConversation = async (buyerId, otherUserId, otherRole, contextId) => {
    const otherCol = otherColumn(otherRole);
    const ctxCol = contextColumn(otherRole);

    const [rows] = await db.query(
        `SELECT * FROM conversations
        WHERE buyer_id = ? AND ${otherCol} = ?
        AND ${contextId ? `${ctxCol} = ?` : `${ctxCol} IS NULL`}`,
        contextId ? [buyerId, otherUserId, contextId] : [buyerId, otherUserId]
    );
    return rows[0];
};

exports.createConversation = async (buyerId, otherUserId, otherRole, contextId) => {
    const otherCol = otherColumn(otherRole);
    const ctxCol = contextColumn(otherRole);

    const [result] = await db.query(
        `INSERT INTO conversations (buyer_id, ${otherCol}, ${ctxCol})
        VALUES (?, ?, ?)`,
        [buyerId, otherUserId, contextId || null]
    );
    return result.insertId;
};

exports.findConversationById = async (conversationId) => {
    const [rows] = await db.query(
        "SELECT * FROM conversations WHERE id = ?",
        [conversationId]
    );
    return rows[0];
};

// (UI/UX remediation) - added my_muted_at/my_archived_at
// columns (same CASE-per-participant shape as my_cleared_at already
// has) and an `archived` filter: false (default) excludes archived
// conversations from the normal Messages list, true returns only the
// archived ones for the "Archived" view. Params are built as an array
// rather than counted by hand, since this query is long enough that a
// manual positional count would be an easy place to introduce a
// mismatch bug.
exports.findConversationsByUser = async (userId, { archived = false } = {}) => {
    const params = [];
    const push3 = () => params.push(userId, userId, userId);

    let sql = `SELECT c.*,
                p.name AS product_name,
                o.order_number,
                buyer.first_name AS buyer_first_name, buyer.last_name AS buyer_last_name, buyer.photo_url AS buyer_photo_url,
                seller.first_name AS seller_first_name, seller.last_name AS seller_last_name, seller.photo_url AS seller_photo_url,
                agent.first_name AS agent_first_name, agent.last_name AS agent_last_name, agent.photo_url AS agent_photo_url,
                CASE
                    WHEN c.buyer_id = ? THEN c.buyer_cleared_at
                    WHEN c.seller_id = ? THEN c.seller_cleared_at
                    WHEN c.delivery_agent_id = ? THEN c.agent_cleared_at
                END AS my_cleared_at,
                CASE
                    WHEN c.buyer_id = ? THEN c.buyer_muted_at
                    WHEN c.seller_id = ? THEN c.seller_muted_at
                    WHEN c.delivery_agent_id = ? THEN c.agent_muted_at
                END AS my_muted_at,
                CASE
                    WHEN c.buyer_id = ? THEN c.buyer_archived_at
                    WHEN c.seller_id = ? THEN c.seller_archived_at
                    WHEN c.delivery_agent_id = ? THEN c.agent_archived_at
                END AS my_archived_at,
                (
                    SELECT CASE
                        WHEN m.is_deleted THEN 'Message deleted'
                        WHEN m.message = '' AND m.attachment_type = 'image' THEN '📷 Photo'
                        WHEN m.message = '' AND m.attachment_type = 'video' THEN '🎥 Video'
                        WHEN m.message = '' AND m.attachment_type = 'audio' THEN '🎵 Audio'
                        WHEN m.message = '' AND m.attachment_type = 'file' THEN '📎 File'
                        ELSE m.message
                    END
                    FROM messages m
                    WHERE m.conversation_id = c.id
                    AND (
                        (c.buyer_id = ? AND (c.buyer_cleared_at IS NULL OR m.created_at > c.buyer_cleared_at)) OR
                        (c.seller_id = ? AND (c.seller_cleared_at IS NULL OR m.created_at > c.seller_cleared_at)) OR
                        (c.delivery_agent_id = ? AND (c.agent_cleared_at IS NULL OR m.created_at > c.agent_cleared_at))
                    )
                    ORDER BY m.created_at DESC LIMIT 1
                ) AS last_message,
                (
                    SELECT COUNT(*) FROM messages m
                    WHERE m.conversation_id = c.id
                    AND m.sender_id != ? AND m.is_read = 0
                    AND m.is_deleted = 0
                    AND (
                        (c.buyer_id = ? AND (c.buyer_cleared_at IS NULL OR m.created_at > c.buyer_cleared_at)) OR
                        (c.seller_id = ? AND (c.seller_cleared_at IS NULL OR m.created_at > c.seller_cleared_at)) OR
                        (c.delivery_agent_id = ? AND (c.agent_cleared_at IS NULL OR m.created_at > c.agent_cleared_at))
                    )
                ) AS unread_count
        FROM conversations c
        LEFT JOIN products p ON p.id = c.product_id
        LEFT JOIN orders o ON o.id = c.order_id
        LEFT JOIN users buyer ON buyer.id = c.buyer_id
        LEFT JOIN users seller ON seller.id = c.seller_id
        LEFT JOIN users agent ON agent.id = c.delivery_agent_id
        WHERE (c.buyer_id = ? OR c.seller_id = ? OR c.delivery_agent_id = ?)
        AND NOT (
            (c.buyer_id = ? AND c.buyer_deleted_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM messages n WHERE n.conversation_id = c.id AND n.created_at > c.buyer_deleted_at)) OR
            (c.seller_id = ? AND c.seller_deleted_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM messages n WHERE n.conversation_id = c.id AND n.created_at > c.seller_deleted_at)) OR
            (c.delivery_agent_id = ? AND c.agent_deleted_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM messages n WHERE n.conversation_id = c.id AND n.created_at > c.agent_deleted_at))
        )
        AND ${archived ? "" : "NOT"} (
            (c.buyer_id = ? AND c.buyer_archived_at IS NOT NULL) OR
            (c.seller_id = ? AND c.seller_archived_at IS NOT NULL) OR
            (c.delivery_agent_id = ? AND c.agent_archived_at IS NOT NULL)
        )
        ORDER BY COALESCE((SELECT MAX(l.created_at) FROM messages l WHERE l.conversation_id = c.id), c.created_at) DESC`;

    // my_cleared_at, my_muted_at, my_archived_at (3x3), last_message
    // subquery (3), unread_count subquery (1+3), main WHERE (3), NOT
    // deleted (3), archived filter (3) - in that exact order, matching
    // the ? placeholders above top to bottom.
    push3(); push3(); push3();
    push3();
    params.push(userId); push3();
    push3();
    push3();
    push3();

    const [rows] = await db.query(sql, params);
    return rows.map((row) => ({ ...row, last_message: decryptText(row.last_message) }));
};

// Total unread-message count across every conversation the user is a
// participant in, for the header's "Messages" nav badge (Phase A3) -
// same per-conversation unread definition findConversationsByUser uses
// (unread = not mine, unread, not deleted, and after my own clear point),
// just summed server-side instead of pulling every conversation row down
// to the client to add up.
exports.countUnreadMessages = async (userId) => {
    const [rows] = await db.query(
        `SELECT COALESCE(SUM(unread), 0) AS total_unread FROM (
            SELECT (
                SELECT COUNT(*) FROM messages m
                WHERE m.conversation_id = c.id
                AND m.sender_id != ? AND m.is_read = 0
                AND m.is_deleted = 0
                AND (
                    (c.buyer_id = ? AND (c.buyer_cleared_at IS NULL OR m.created_at > c.buyer_cleared_at)) OR
                    (c.seller_id = ? AND (c.seller_cleared_at IS NULL OR m.created_at > c.seller_cleared_at)) OR
                    (c.delivery_agent_id = ? AND (c.agent_cleared_at IS NULL OR m.created_at > c.agent_cleared_at))
                )
            ) AS unread
            FROM conversations c
            WHERE (c.buyer_id = ? OR c.seller_id = ? OR c.delivery_agent_id = ?)
            AND NOT (
                (c.buyer_id = ? AND c.buyer_deleted_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM messages n WHERE n.conversation_id = c.id AND n.created_at > c.buyer_deleted_at)) OR
                (c.seller_id = ? AND c.seller_deleted_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM messages n WHERE n.conversation_id = c.id AND n.created_at > c.seller_deleted_at)) OR
                (c.delivery_agent_id = ? AND c.agent_deleted_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM messages n WHERE n.conversation_id = c.id AND n.created_at > c.agent_deleted_at))
            )
        ) t`,
        [userId, userId, userId, userId, userId, userId, userId, userId, userId, userId]
    );
    return rows[0].total_unread;
};

exports.touchConversation = async (conversationId) => {
    await db.query(
        "UPDATE conversations SET updated_at = NOW() WHERE id = ?",
        [conversationId]
    );
};

// `attachment` is optional: { url, type, name, size } or null/undefined.
exports.createMessage = async (conversationId, senderId, message, attachment, replyToId) => {
    const [result] = await db.query(
        `INSERT INTO messages (conversation_id, sender_id, message, reply_to_id, attachment_url, attachment_type, attachment_name, attachment_size)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            conversationId,
            senderId,
            encryptText(message || ""),
            replyToId || null,
            attachment?.url || null,
            attachment?.type || null,
            attachment?.name || null,
            attachment?.size || null
        ]
    );
    return result.insertId;
};

// `clearedAt`: when set, messages sent before this timestamp are hidden -
// this is what makes "clear chat" per-user (it never touches the other
// participant's copy, and never actually deletes rows other people may
// still need for order/dispute history).
exports.findMessages = async (conversationId, clearedAt) => {
    const [rows] = await db.query(
        `SELECT m.id, m.sender_id, m.message, m.reply_to_id, m.attachment_url, m.attachment_type, m.attachment_name,
                m.attachment_size, m.is_read, m.delivered_at, m.read_at, m.is_deleted, m.created_at,
                rm.sender_id AS reply_sender_id, rm.message AS reply_message,
                rm.attachment_type AS reply_attachment_type, rm.is_deleted AS reply_is_deleted
        FROM messages m
        LEFT JOIN messages rm ON rm.id = m.reply_to_id AND rm.conversation_id = m.conversation_id
        WHERE m.conversation_id = ?
        ${clearedAt ? "AND m.created_at > ?" : ""}
        ORDER BY m.created_at ASC`,
        clearedAt ? [conversationId, clearedAt] : [conversationId]
    );
    return rows.map((row) => ({ ...row, message: decryptText(row.message), reply_message: decryptText(row.reply_message) }));
};

// Every reaction row for every (non-tombstoned) message in the given
// conversation, in one query - findMessages() callers group these by
// message_id in the service layer rather than issuing one query per
// message.
exports.findReactionsForConversation = async (conversationId, clearedAt) => {
    const [rows] = await db.query(
        `SELECT r.message_id, r.emoji, r.user_id
        FROM message_reactions r
        JOIN messages m ON m.id = r.message_id
        WHERE m.conversation_id = ?
        ${clearedAt ? "AND m.created_at > ?" : ""}`,
        clearedAt ? [conversationId, clearedAt] : [conversationId]
    );
    return rows;
};

exports.markMessagesRead = async (conversationId, readerId) => {
    await db.query(
        `UPDATE messages
        SET is_read = 1, read_at = COALESCE(read_at, NOW()), delivered_at = COALESCE(delivered_at, NOW())
        WHERE conversation_id = ? AND sender_id != ? AND is_read = 0`,
        [conversationId, readerId]
    );
};

// Marks messages as having reached the recipient's client, without
// necessarily having been read yet - powers the single-check vs
// double-check distinction in the UI. Called whenever a participant
// fetches/opens a conversation.
exports.markDelivered = async (conversationId, recipientId) => {
    await db.query(
        `UPDATE messages
        SET delivered_at = NOW()
        WHERE conversation_id = ? AND sender_id != ? AND delivered_at IS NULL`,
        [conversationId, recipientId]
    );
};

exports.addReaction = async (messageId, userId, emoji) => {
    await db.query(
        `INSERT IGNORE INTO message_reactions (message_id, user_id, emoji)
        VALUES (?, ?, ?)`,
        [messageId, userId, emoji]
    );
};

exports.removeReaction = async (messageId, userId, emoji) => {
    await db.query(
        `DELETE FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?`,
        [messageId, userId, emoji]
    );
};

exports.findReactionsForMessage = async (messageId) => {
    const [rows] = await db.query(
        `SELECT emoji, user_id FROM message_reactions WHERE message_id = ?`,
        [messageId]
    );
    return rows;
};

// Message text is encrypted in the database, so SQL cannot match it: the newest
// messages are decrypted and filtered here, within fixed bounds.
const SEARCH_WINDOW = 2000;
const SEARCH_RESULTS = 50;
const filterByText = (rows, query) => {
    const needle = String(query).toLowerCase();
    const matches = [];
    for (const row of rows) {
        const message = decryptText(row.message) || "";
        if (message.toLowerCase().includes(needle)) matches.push({ ...row, message });
        if (matches.length === SEARCH_RESULTS) break;
    }
    return matches;
};

// `clearedAt` is applied the same way as findMessages(), so a search never
// surfaces something the user has "cleared" from view.
exports.searchMessages = async (conversationId, query, clearedAt) => {
    const [rows] = await db.query(
        `SELECT id, sender_id, message, attachment_url, attachment_type, attachment_name, created_at
        FROM messages
        WHERE conversation_id = ? AND is_deleted = 0
        ${clearedAt ? "AND created_at > ?" : ""}
        ORDER BY created_at DESC
        LIMIT ${SEARCH_WINDOW}`,
        clearedAt ? [conversationId, clearedAt] : [conversationId]
    );
    return filterByText(rows, query);
};

// Cross-conversation search (Phase 8, UI/UX remediation) - same
// escaping and "respect each conversation's own clear point" logic as
// searchMessages above, run across every conversation this user
// participates in (deleted-for-them conversations excluded, same as
// findConversationsByUser's own NOT (...) clause). Each result carries
// which conversation it's in and the other participant's name, so the
// UI can deep-link straight into the right thread without a second
// round trip.
exports.searchMessagesAcrossConversations = async (userId, query) => {
    const [rows] = await db.query(
        `SELECT
            m.id, m.conversation_id, m.sender_id, m.message,
            m.attachment_url, m.attachment_type, m.attachment_name, m.created_at,
            CASE
                WHEN c.buyer_id = ? THEN COALESCE(seller.first_name, agent.first_name)
                WHEN c.seller_id = ? THEN COALESCE(buyer.first_name, agent.first_name)
                ELSE COALESCE(buyer.first_name, seller.first_name)
            END AS other_first_name,
            CASE
                WHEN c.buyer_id = ? THEN COALESCE(seller.last_name, agent.last_name)
                WHEN c.seller_id = ? THEN COALESCE(buyer.last_name, agent.last_name)
                ELSE COALESCE(buyer.last_name, seller.last_name)
            END AS other_last_name
        FROM messages m
        JOIN conversations c ON c.id = m.conversation_id
        LEFT JOIN users buyer ON buyer.id = c.buyer_id
        LEFT JOIN users seller ON seller.id = c.seller_id
        LEFT JOIN users agent ON agent.id = c.delivery_agent_id
        WHERE (c.buyer_id = ? OR c.seller_id = ? OR c.delivery_agent_id = ?)
        AND m.is_deleted = 0
        AND NOT (
            (c.buyer_id = ? AND c.buyer_deleted_at IS NOT NULL AND m.created_at <= c.buyer_deleted_at) OR
            (c.seller_id = ? AND c.seller_deleted_at IS NOT NULL AND m.created_at <= c.seller_deleted_at) OR
            (c.delivery_agent_id = ? AND c.agent_deleted_at IS NOT NULL AND m.created_at <= c.agent_deleted_at)
        )
        ORDER BY m.created_at DESC
        LIMIT ${SEARCH_WINDOW}`,
        [userId, userId, userId, userId, userId, userId, userId, userId, userId, userId]
    );
    return filterByText(rows, query);
};

exports.findMessageById = async (messageId) => {
    const [rows] = await db.query("SELECT * FROM messages WHERE id = ?", [messageId]);
    return rows[0];
};

// "Delete message" (sender only, delete-for-everyone): content is wiped
// and is_deleted set, rather than removing the row - so message ordering,
// unread counts, and any order/dispute audit trail relying on the
// conversation stay intact, and the other participant sees a tombstone
// instead of the chat silently reflowing.
exports.softDeleteMessage = async (messageId) => {
    await db.query(
        `UPDATE messages
        SET message = '', attachment_url = NULL, attachment_type = NULL, attachment_name = NULL,
            attachment_size = NULL, is_deleted = TRUE, deleted_at = NOW()
        WHERE id = ?`,
        [messageId]
    );
};

exports.setClearedAt = async (conversationId, clearedColumn) => {
    await db.query(
        `UPDATE conversations SET ${clearedColumn} = NOW() WHERE id = ?`,
        [conversationId]
    );
};

// "Delete chat" (list-level, per-user): stamps this user's deleted_at
// column. The conversation stops appearing in findConversationsByUser for
// them until a message newer than that stamp arrives. (Not conversations.updated_at:
// the database bumps it on every update, including this one and "clear chat".)
exports.setDeletedAt = async (conversationId, deletedColumn) => {
    await db.query(
        `UPDATE conversations SET ${deletedColumn} = NOW() WHERE id = ?`,
        [conversationId]
    );
};


// A message can only be replied to inside its own conversation. Returns the
// row (id, sender_id, message, attachment_type, is_deleted) or null.
exports.findReplyTarget = async (conversationId, messageId) => {
    const [rows] = await db.query(
        `SELECT id, sender_id, message, attachment_type, is_deleted
        FROM messages WHERE id = ? AND conversation_id = ?`,
        [messageId, conversationId]
    );
    return rows[0] ? { ...rows[0], message: decryptText(rows[0].message) } : null;
};

// Who is involved in an order: the buyer, every seller with items in it (including the
// per-seller sub-orders of a split order) and the delivery providers assigned to it.
exports.findOrderParties = async (orderId) => {
    const [orders] = await db.query("SELECT id, buyer_id FROM orders WHERE id = ?", [orderId]);
    if (!orders[0]) return null;
    const [sellers] = await db.query(
        `SELECT DISTINCT oi.seller_id FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        WHERE o.id = ? OR o.parent_order_id = ?`,
        [orderId, orderId]
    );
    const [agents] = await db.query(
        `SELECT d.agent_id FROM deliveries d
        JOIN orders o ON o.id = d.order_id
        WHERE (o.id = ? OR o.parent_order_id = ?) AND d.status <> 'failed'
        ORDER BY d.id DESC`,
        [orderId, orderId]
    );
    return {
        buyerId: orders[0].buyer_id,
        sellerIds: sellers.map((r) => r.seller_id),
        agentIds: agents.map((r) => r.agent_id)
    };
};

const PARTY_COLUMN = { buyer: "buyer_id", seller: "seller_id", delivery_agent: "delivery_agent_id" };

// `parties` is exactly two of { buyer, seller, delivery_agent } -> user id. Column names come
// from the fixed map above, never from input.
exports.findOrCreateOrderConversation = async (parties, orderId) => {
    const roles = Object.keys(PARTY_COLUMN).filter((role) => parties[role]);
    const columns = roles.map((role) => PARTY_COLUMN[role]);
    const ids = roles.map((role) => parties[role]);
    const [existing] = await db.query(
        `SELECT * FROM conversations WHERE order_id = ? AND ${columns.map((c) => `${c} = ?`).join(" AND ")} LIMIT 1`,
        [orderId, ...ids]
    );
    if (existing[0]) return existing[0];
    const [result] = await db.query(
        `INSERT INTO conversations (order_id, ${columns.join(", ")}) VALUES (?, ?, ?)`,
        [orderId, ...ids]
    );
    return exports.findConversationById(result.insertId);
};
