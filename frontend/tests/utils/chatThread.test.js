import { describe, it, expect } from "vitest";
import { countUnread, findFirstUnreadId, isLocalId, receiptStatus, replyPreviewText, settleLocalMessage } from "../../src/utils/chatThread";

const labels = { deleted: "deleted", photo: "Photo", video: "Video", voice: "Voice", file: "File" };

describe("unread boundary", () => {
    const msgs = [
        { id: 1, sender_id: 2, is_read: true },
        { id: 2, sender_id: 1, is_read: false },
        { id: 3, sender_id: 2, is_read: false },
        { id: 4, sender_id: 2, is_read: false, read_at: null }
    ];
    it("finds the first unread message from the other person", () => {
        expect(findFirstUnreadId(msgs, 1)).toBe(3);
        expect(countUnread(msgs, 1)).toBe(2);
    });
    it("ignores my own messages, read and deleted ones", () => {
        expect(findFirstUnreadId([{ id: 1, sender_id: 1, is_read: false }], 1)).toBeNull();
        expect(findFirstUnreadId([{ id: 1, sender_id: 2, read_at: "2026-01-01" }], 1)).toBeNull();
        expect(findFirstUnreadId([{ id: 1, sender_id: 2, is_deleted: true }], 1)).toBeNull();
        expect(findFirstUnreadId(null, 1)).toBeNull();
    });
});

describe("receiptStatus", () => {
    it("orders sending, failed, sent, delivered, read", () => {
        expect(receiptStatus({ client_status: "sending" })).toBe("sending");
        expect(receiptStatus({ client_status: "failed" })).toBe("failed");
        expect(receiptStatus({})).toBe("sent");
        expect(receiptStatus({ delivered_at: "x" })).toBe("delivered");
        expect(receiptStatus({ delivered_at: "x", read_at: "y" })).toBe("read");
    });
});

describe("settleLocalMessage", () => {
    it("swaps the optimistic copy for the saved one in place", () => {
        const list = [{ id: 1 }, { id: "local-1" }, { id: 3 }];
        const out = settleLocalMessage(list, "local-1", { id: 9, message: "hi" });
        expect(out.map((m) => m.id)).toEqual([1, 9, 3]);
        expect(out[1].reactions).toEqual([]);
    });
    it("does not duplicate when the socket already delivered the saved message", () => {
        const list = [{ id: 9 }, { id: "local-1" }];
        const out = settleLocalMessage(list, "local-1", { id: 9 });
        expect(out.map((m) => m.id)).toEqual([9]);
    });
    it("appends if the local copy is gone", () => {
        expect(settleLocalMessage([{ id: 1 }], "local-x", { id: 2 }).map((m) => m.id)).toEqual([1, 2]);
    });
    it("recognises local ids", () => {
        expect(isLocalId("local-5")).toBe(true);
        expect(isLocalId(5)).toBe(false);
    });
});

describe("replyPreviewText", () => {
    it("returns null for a plain message", () => {
        expect(replyPreviewText({}, labels)).toBeNull();
    });
    it("uses text, then the attachment kind, and never leaks a deleted original", () => {
        expect(replyPreviewText({ reply_to_id: 1, reply_message: "hello" }, labels)).toBe("hello");
        expect(replyPreviewText({ reply_to_id: 1, reply_message: "", reply_attachment_type: "image" }, labels)).toBe("Photo");
        expect(replyPreviewText({ reply_to_id: 1, reply_attachment_type: "audio" }, labels)).toBe("Voice");
        expect(replyPreviewText({ reply_to_id: 1, reply_attachment_type: "file" }, labels)).toBe("File");
        expect(replyPreviewText({ reply_to_id: 1, reply_is_deleted: true, reply_message: "secret" }, labels)).toBe("deleted");
    });
});
