// Pure helpers for the conversation screen (kept out of the component so
// they can be unit-tested).

// id of the first message from the other person that the viewer has not
// read yet, or null. Used to draw the "Unread messages" divider.
export function findFirstUnreadId(messages, viewerId) {
    if (!Array.isArray(messages)) return null;
    const first = messages.find(
        (m) => !m.is_deleted && m.sender_id !== viewerId && !m.is_read && !m.read_at
    );
    return first ? first.id : null;
}

export function countUnread(messages, viewerId) {
    if (!Array.isArray(messages)) return 0;
    return messages.filter(
        (m) => !m.is_deleted && m.sender_id !== viewerId && !m.is_read && !m.read_at
    ).length;
}

export const isLocalId = (id) => typeof id === "string" && id.startsWith("local-");

// Delivery state shown next to a message the viewer sent.
export function receiptStatus(message) {
    if (message.client_status === "sending") return "sending";
    if (message.client_status === "failed") return "failed";
    if (message.read_at) return "read";
    if (message.delivered_at) return "delivered";
    return "sent";
}

// Replace the optimistic copy of a message with the server's copy. The
// socket may already have delivered the server copy, so never duplicate.
export function settleLocalMessage(messages, localId, saved) {
    const withoutLocal = messages.filter((m) => m.id !== localId);
    if (withoutLocal.some((m) => m.id === saved.id)) return withoutLocal;
    const at = messages.findIndex((m) => m.id === localId);
    const next = { reactions: [], ...saved };
    if (at === -1) return [...withoutLocal, next];
    const copy = [...messages];
    copy.splice(at, 1, next);
    return copy;
}

// What a quoted reply shows for the original message.
export function replyPreviewText(message, labels) {
    if (!message.reply_to_id) return null;
    if (message.reply_is_deleted) return labels.deleted;
    if (message.reply_message) return message.reply_message;
    const kind = message.reply_attachment_type;
    if (kind === "image") return labels.photo;
    if (kind === "video") return labels.video;
    if (kind === "audio") return labels.voice;
    if (kind) return labels.file;
    return labels.deleted;
}
