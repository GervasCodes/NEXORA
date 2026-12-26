// Phase 5: direct-to-Cloudinary upload with per-file progress, chunking for
// large videos and automatic retries. The server only signs the upload and
// afterwards verifies what actually arrived (see productMedia.service.js).
import api from "../api/client";

const RETRIES = 3;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Error codes the UI turns into a specific, translated message (see
// uploadErrorKey below). Keeping them as codes (not text) lets en/sw share them.
export const UPLOAD_ERR = {
    NETWORK: "network",
    TIMEOUT: "timeout",
    BLOCKED: "blocked",
    TOO_LARGE: "tooLarge",
    BAD_TYPE: "badType",
    UNAVAILABLE: "unavailable",
    SIGNATURE: "signature",
    CANCELLED: "cancelled",
    SERVER: "server",
    UNKNOWN: "unknown"
};

const UPLOAD_TIMEOUT_MS = 120000; // per request; a 6 MB chunk on 2G still fits

const codeFromStatus = (status, message = "") => {
    if (status === 413) return UPLOAD_ERR.TOO_LARGE;
    if (status === 401 || status === 403) return UPLOAD_ERR.SIGNATURE;
    if (status === 503) return UPLOAD_ERR.UNAVAILABLE;
    if (status === 400 && /format|type|not allowed|invalid image|invalid video/i.test(message)) return UPLOAD_ERR.BAD_TYPE;
    if (status === 400 && /too large|file size|maximum/i.test(message)) return UPLOAD_ERR.TOO_LARGE;
    if (status >= 500 || status === 429) return UPLOAD_ERR.SERVER;
    return UPLOAD_ERR.UNKNOWN;
};

// Was the request refused by our own Content-Security-Policy? A blocked XHR
// only fires `error` (no status), so without this it looked exactly like being
// offline. We listen for the browser's violation event while uploading.
function watchCspBlock(url) {
    if (typeof document === "undefined") return { blocked: () => false, stop() {} };
    let hit = false;
    const onViolation = (e) => {
        if (e.violatedDirective?.startsWith("connect-src") && String(e.blockedURI || "").startsWith(new URL(url).origin)) hit = true;
    };
    document.addEventListener("securitypolicyviolation", onViolation);
    return { blocked: () => hit, stop: () => document.removeEventListener("securitypolicyviolation", onViolation) };
}

// One XHR request. Resolves with parsed JSON; rejects with { code, retryable }.
function xhrPost(url, form, headers, onProgress, signal) {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        const csp = watchCspBlock(url);
        const done = (fn) => (arg) => { csp.stop(); fn(arg); };
        xhr.open("POST", url);
        xhr.timeout = UPLOAD_TIMEOUT_MS;
        Object.entries(headers || {}).forEach(([k, v]) => xhr.setRequestHeader(k, v));
        xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded, e.total);
        xhr.onload = done(() => {
            let body = null;
            try { body = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
            if (xhr.status >= 200 && xhr.status < 300) return resolve(body);
            const message = body?.error?.message || `Upload failed (${xhr.status})`;
            const err = new Error(message);
            err.status = xhr.status;
            err.code = codeFromStatus(xhr.status, message);
            err.retryable = xhr.status >= 500 || xhr.status === 429;
            reject(err);
        });
        xhr.onerror = done(() => {
            const blocked = csp.blocked();
            reject(Object.assign(new Error(blocked ? "Upload blocked by the site security policy" : "Network error"), {
                code: blocked ? UPLOAD_ERR.BLOCKED : UPLOAD_ERR.NETWORK,
                retryable: !blocked // retrying a CSP block can never succeed
            }));
        });
        xhr.ontimeout = done(() => reject(Object.assign(new Error("Upload timed out"), { code: UPLOAD_ERR.TIMEOUT, retryable: true })));
        xhr.onabort = done(() => reject(Object.assign(new Error("Cancelled"), { code: UPLOAD_ERR.CANCELLED, retryable: false, cancelled: true })));
        signal?.addEventListener("abort", () => xhr.abort(), { once: true });
        xhr.send(form);
    });
}

// i18n key for any error thrown by this module or by the sign/register calls.
export function uploadErrorKey(err) {
    const status = err?.response?.status;
    const code = err?.code === "DIRECT_UPLOAD_UNAVAILABLE" || err?.response?.data?.code === "DIRECT_UPLOAD_UNAVAILABLE"
        ? UPLOAD_ERR.UNAVAILABLE
        : (Object.values(UPLOAD_ERR).includes(err?.code) ? err.code : (status ? codeFromStatus(status, err?.response?.data?.message) : null));
    if (!code || code === UPLOAD_ERR.UNKNOWN) return null; // caller falls back to the server's own message
    return `upload.err.${code}`;
}

async function withRetry(fn, signal) {
    let lastErr;
    for (let attempt = 0; attempt < RETRIES; attempt += 1) {
        try {
            return await fn();
        } catch (err) {
            lastErr = err;
            if (!err.retryable || signal?.aborted) break;
            await sleep(600 * 2 ** attempt + Math.floor(Math.random() * 250));
        }
    }
    throw lastErr;
}

function buildForm(sign, file) {
    const form = new FormData();
    form.append("file", file);
    form.append("api_key", sign.apiKey);
    form.append("timestamp", sign.params.timestamp);
    form.append("signature", sign.signature);
    form.append("folder", sign.params.folder);
    form.append("allowed_formats", sign.params.allowed_formats);
    return form;
}

// Uploads `file` and resolves with the Cloudinary response ({ public_id, ... }).
export async function uploadToCloudinary(sign, file, { onProgress, signal } = {}) {
    if (file.size <= sign.chunkBytes) {
        return withRetry(
            () => xhrPost(sign.uploadUrl, buildForm(sign, file), null, (l, t) => onProgress?.(Math.round((l / t) * 100)), signal),
            signal
        );
    }

    // Chunked (large videos): same signed params, Content-Range per slice.
    const uploadId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let result = null;
    for (let start = 0; start < file.size; start += sign.chunkBytes) {
        const end = Math.min(start + sign.chunkBytes, file.size);
        const slice = file.slice(start, end);
        result = await withRetry(
            () => xhrPost(
                sign.uploadUrl,
                buildForm(sign, slice),
                { "X-Unique-Upload-Id": uploadId, "Content-Range": `bytes ${start}-${end - 1}/${file.size}` },
                (l) => onProgress?.(Math.round(((start + l) / file.size) * 100)),
                signal
            ),
            signal
        );
    }
    return result;
}

// Should a failed direct upload be retried THROUGH OUR SERVER instead? Yes when
// the browser simply could not reach Cloudinary (blocked by CSP / ad-blocker /
// firewall, dropped connection, timeout) or the signing step could not run. No
// when the file itself is the problem (too big, wrong type), the product is full,
// or the person cancelled - sending it via the server would fail the same way.
const RELAY_CODES = new Set([
    UPLOAD_ERR.NETWORK, UPLOAD_ERR.TIMEOUT, UPLOAD_ERR.BLOCKED,
    UPLOAD_ERR.UNAVAILABLE, UPLOAD_ERR.SIGNATURE, UPLOAD_ERR.SERVER, UPLOAD_ERR.UNKNOWN
]);
export function shouldRelay(err) {
    if (!err || err.cancelled || err.code === UPLOAD_ERR.CANCELLED) return false;
    if (err.response) {
        // The sign call itself: only a missing/overloaded signer is worth a fallback.
        return err.response.status === 503 || err.response.status >= 500;
    }
    if (err.code === "ERR_CANCELED") return false;
    // No response at all on the sign call (axios network error) or a Cloudinary-side code.
    return err.code === "ERR_NETWORK" || err.code === "ECONNABORTED" || RELAY_CODES.has(err.code);
}

// Fallback: send the file to our API, which stores it on Cloudinary and records it.
export async function relayMediaItem(productId, kind, file, edits, { onProgress, signal } = {}) {
    const form = new FormData();
    form.append("kind", kind);
    form.append("file", file, file.name || (kind === "video" ? "video.mp4" : "photo.webp"));
    if (edits) form.append("edits", JSON.stringify(edits));
    const { data } = await api.post(`/products/${productId}/media/upload`, form, {
        signal,
        uploadInline: true, // the media tile draws its own percentage spinner
        timeout: 10 * 60 * 1000,
        onUploadProgress: (e) => e.total && onProgress?.(Math.round((e.loaded / e.total) * 100))
    });
    return data.data;
}

// Whole pipeline for one media item: sign -> upload -> register. If the browser
// cannot reach Cloudinary, the same file is sent through our server instead.
export async function uploadMediaItem(productId, kind, file, edits, handlers = {}) {
    let uploaded;
    try {
        const { data: signed } = await api.post(`/products/${productId}/media/sign`, { kind });
        uploaded = await uploadToCloudinary(signed.data, file, handlers);
    } catch (err) {
        if (!shouldRelay(err) || handlers.signal?.aborted) throw err;
        handlers.onProgress?.(0);
        return relayMediaItem(productId, kind, file, edits, handlers);
    }
    const { data: registered } = await api.post(`/products/${productId}/media`, {
        kind,
        publicId: uploaded.public_id,
        edits
    });
    return registered.data;
}
