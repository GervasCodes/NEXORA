import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("../../src/api/client", () => ({ default: { post: vi.fn() } }));
import api from "../../src/api/client";

import { uploadToCloudinary, uploadMediaItem, shouldRelay, uploadErrorKey, UPLOAD_ERR } from "../../src/utils/mediaUpload";

const sign = { uploadUrl: "https://api.cloudinary.com/v1_1/demo/image/upload", apiKey: "k", signature: "s", params: { timestamp: 1, folder: "f", allowed_formats: "jpg" }, chunkBytes: 6 * 1024 * 1024 };
const file = { size: 1000, slice: () => ({}) };

// Minimal controllable XMLHttpRequest.
let behaviours;
let sent;
class FakeXHR {
    constructor() { this.upload = {}; this.status = 0; this.responseText = ""; sent.push(this); }
    open() {}
    setRequestHeader() {}
    send() {
        const next = behaviours.shift() || { type: "ok" };
        queueMicrotask(() => {
            if (next.type === "ok") { this.status = 200; this.responseText = JSON.stringify({ public_id: "p1" }); this.onload(); }
            else if (next.type === "status") { this.status = next.status; this.responseText = JSON.stringify({ error: { message: next.message || "x" } }); this.onload(); }
            else if (next.type === "network") { next.beforeError?.(); this.onerror(); }
            else if (next.type === "timeout") this.ontimeout();
        });
    }
    abort() { this.onabort?.(); }
}

beforeEach(() => { behaviours = []; sent = []; vi.stubGlobal("XMLHttpRequest", FakeXHR); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const settle = async (p) => { const r = p.then((v) => ({ v }), (e) => ({ e })); await vi.runAllTimersAsync(); return r; };

describe("uploadToCloudinary error classification", () => {
    it("succeeds and returns the Cloudinary response", async () => {
        const { v } = await settle(uploadToCloudinary(sign, file));
        expect(v.public_id).toBe("p1");
    });

    it("retries a dropped connection, then reports a network error", async () => {
        behaviours = [{ type: "network" }, { type: "network" }, { type: "network" }];
        const { e } = await settle(uploadToCloudinary(sign, file));
        expect(e.code).toBe(UPLOAD_ERR.NETWORK);
        expect(sent).toHaveLength(3);
    });

    it("recovers when a later attempt works (keeps the file, no failure shown)", async () => {
        behaviours = [{ type: "network" }, { type: "ok" }];
        const { v } = await settle(uploadToCloudinary(sign, file));
        expect(v.public_id).toBe("p1");
    });

    it("recognises a Content-Security-Policy block and does NOT retry it", async () => {
        behaviours = [{ type: "network", beforeError: () => {
            const ev = new Event("securitypolicyviolation");
            ev.violatedDirective = "connect-src";
            ev.blockedURI = "https://api.cloudinary.com/v1_1/demo/image/upload";
            document.dispatchEvent(ev);
        } }];
        const { e } = await settle(uploadToCloudinary(sign, file));
        expect(e.code).toBe(UPLOAD_ERR.BLOCKED);
        expect(sent).toHaveLength(1);
        expect(uploadErrorKey(e)).toBe("upload.err.blocked");
    });

    it("maps a timeout and retries it", async () => {
        behaviours = [{ type: "timeout" }, { type: "timeout" }, { type: "timeout" }];
        const { e } = await settle(uploadToCloudinary(sign, file));
        expect(e.code).toBe(UPLOAD_ERR.TIMEOUT);
        expect(sent).toHaveLength(3);
    });

    it.each([
        [413, "x", "tooLarge"],
        [400, "Invalid image file", "badType"],
        [401, "Invalid Signature", "signature"]
    ])("status %i (%s) -> %s and is not retried", async (status, message, code) => {
        behaviours = [{ type: "status", status, message }];
        const { e } = await settle(uploadToCloudinary(sign, file));
        expect(e.code).toBe(code);
        expect(sent).toHaveLength(1);
    });

    it("a 503 from the upload host is transient: retried, then reported as unavailable", async () => {
        behaviours = [{ type: "status", status: 503 }, { type: "status", status: 503 }, { type: "status", status: 503 }];
        const { e } = await settle(uploadToCloudinary(sign, file));
        expect(e.code).toBe("unavailable");
        expect(sent).toHaveLength(3);
    });

    it("retries a 500 from the upload host", async () => {
        behaviours = [{ type: "status", status: 502 }, { type: "ok" }];
        const { v } = await settle(uploadToCloudinary(sign, file));
        expect(v.public_id).toBe("p1");
        expect(sent).toHaveLength(2);
    });

    it("uploads big files in chunks and returns the last response", async () => {
        const big = { size: 13 * 1024 * 1024, slice: () => ({}) };
        const { v } = await settle(uploadToCloudinary(sign, big));
        expect(v.public_id).toBe("p1");
        expect(sent).toHaveLength(3);
    });
});

describe("uploadErrorKey", () => {
    it("recognises the server's DIRECT_UPLOAD_UNAVAILABLE code (sign step)", () => {
        expect(uploadErrorKey({ response: { status: 503, data: { code: "DIRECT_UPLOAD_UNAVAILABLE" } } })).toBe("upload.err.unavailable");
    });
    it("returns null for unknown errors so the server's own message is shown", () => {
        expect(uploadErrorKey(new Error("whatever"))).toBeNull();
    });
});


describe("server-relay fallback", () => {
    it("relays only when the browser could not reach Cloudinary", () => {
        expect(shouldRelay({ code: UPLOAD_ERR.BLOCKED })).toBe(true);
        expect(shouldRelay({ code: UPLOAD_ERR.NETWORK })).toBe(true);
        expect(shouldRelay({ code: "ERR_NETWORK" })).toBe(true);
        expect(shouldRelay({ response: { status: 503 } })).toBe(true);
        expect(shouldRelay({ code: UPLOAD_ERR.TOO_LARGE })).toBe(false);
        expect(shouldRelay({ code: UPLOAD_ERR.BAD_TYPE })).toBe(false);
        expect(shouldRelay({ code: UPLOAD_ERR.CANCELLED, cancelled: true })).toBe(false);
        expect(shouldRelay({ response: { status: 400 } })).toBe(false);
    });

    it("falls back to the API when the direct upload is blocked, and reports progress", async () => {
        api.post.mockReset();
        api.post
            .mockResolvedValueOnce({ data: { data: sign } })                  // /media/sign
            .mockResolvedValueOnce({ data: { data: { id: 9 } } });            // /media/upload (relay)
        // direct upload blocked by CSP
        behaviours = [{ type: "network", beforeError: () => {
            const ev = new Event("securitypolicyviolation");
            ev.violatedDirective = "connect-src";
            ev.blockedURI = "https://api.cloudinary.com/x";
            document.dispatchEvent(ev);
        } }];
        const blob = new Blob(["abc"], { type: "image/jpeg" });
        Object.defineProperty(blob, "size", { value: 1000 });
        const onProgress = vi.fn();
        const { v } = await settle(uploadMediaItem(5, "image", blob, null, { onProgress }));
        expect(v).toEqual({ id: 9 });
        expect(api.post.mock.calls[1][0]).toBe("/products/5/media/upload");
        expect(api.post.mock.calls[1][2].uploadInline).toBe(true);
        expect(onProgress).toHaveBeenCalledWith(0);
    });

    it("does not relay a file the server would also refuse", async () => {
        api.post.mockReset();
        api.post.mockResolvedValueOnce({ data: { data: sign } });
        behaviours = [{ type: "status", status: 413, message: "too large" }];
        const { e } = await settle(uploadMediaItem(5, "image", { size: 1000 }, null, {}));
        expect(e.code).toBe(UPLOAD_ERR.TOO_LARGE);
        expect(api.post).toHaveBeenCalledTimes(1);
    });
});
