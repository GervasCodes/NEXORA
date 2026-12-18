#!/usr/bin/env node
/* Upload diagnostics. Run from backend/:
 *   node scripts/uploadDiagnostics.js [--site https://nexoramarketplace.online]
 * Checks Cloudinary config + signing + reachability, the CSP actually served by
 * the live site (Render ignores frontend/public/_headers), and ClamAV.
 * Prints PASS / WARN / FAIL per check and exits 1 if anything FAILs.
 * Never prints secrets. */
require("dotenv").config();
const net = require("net");
const https = require("https");

const siteArg = process.argv.indexOf("--site");
const SITE = siteArg > -1 ? process.argv[siteArg + 1] : process.env.FRONTEND_URL || process.env.CORS_ORIGIN || "";
let failed = 0;
const out = (level, name, detail = "") => {
    if (level === "FAIL") failed += 1;
    console.log(`${level.padEnd(4)}  ${name}${detail ? ` - ${detail}` : ""}`);
};

const head = (url) =>
    new Promise((resolve, reject) => {
        const req = https.request(url, { method: "GET", timeout: 10000 }, (res) => { res.resume(); resolve(res); });
        req.on("timeout", () => req.destroy(new Error("timeout")));
        req.on("error", reject);
        req.end();
    });

const clamPing = (host, port) =>
    new Promise((resolve) => {
        const sock = net.createConnection({ host, port }, () => sock.write("zPING\0"));
        const timer = setTimeout(() => { sock.destroy(); resolve("timeout"); }, 5000);
        sock.on("data", (d) => { clearTimeout(timer); sock.destroy(); resolve(String(d).includes("PONG") ? "ok" : `unexpected reply`); });
        sock.on("error", (e) => { clearTimeout(timer); resolve(e.code || e.message); });
    });

(async () => {
    // 1. Cloudinary env
    const missing = ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"].filter((k) => !process.env[k]);
    if (missing.length) out("FAIL", "Cloudinary env", `missing ${missing.join(", ")} (signing answers 503 DIRECT_UPLOAD_UNAVAILABLE)`);
    else out("PASS", "Cloudinary env", "cloud name, key and secret are set");

    // 2. Signing sanity + live credential check
    if (!missing.length) {
        const cloudinary = require("../src/config/cloudinary");
        const params = { folder: "diag", allowed_formats: "jpg", timestamp: 1700000000 };
        const a = cloudinary.utils.api_sign_request(params, process.env.CLOUDINARY_API_SECRET);
        const b = cloudinary.utils.api_sign_request({ ...params }, process.env.CLOUDINARY_API_SECRET);
        out(a && a === b ? "PASS" : "FAIL", "Signing is deterministic", "same params give the same signature");
        try {
            await cloudinary.api.ping();
            out("PASS", "Cloudinary API reachable with these credentials");
        } catch (err) {
            out("FAIL", "Cloudinary API ping", err?.error?.message || err.message);
        }
    }

    // 3. Live site headers
    if (!SITE) out("WARN", "Live headers", "pass --site https://your-site to check the CSP and Permissions-Policy actually served");
    else {
        try {
            const res = await head(SITE);
            const csp = String(res.headers["content-security-policy"] || "");
            if (!csp) out("FAIL", "CSP header", "none served");
            else {
                const connect = (csp.match(/connect-src ([^;]+)/) || [])[1] || "";
                out(connect.includes("https://api.cloudinary.com") ? "PASS" : "FAIL", "CSP connect-src allows https://api.cloudinary.com",
                    connect.includes("https://api.cloudinary.com") ? "" : "browser blocks every direct upload; paste the CSP from docs/FRONTEND_CSP.md into Render > Static Site > Settings > Headers");
                const media = (csp.match(/media-src ([^;]+)/) || [])[1] || "";
                out(media.includes("res.cloudinary.com") ? "PASS" : "FAIL", "CSP media-src allows https://res.cloudinary.com", "video playback");
            }
            const pp = String(res.headers["permissions-policy"] || "");
            out(/microphone=\(\s*\)/.test(pp) ? "FAIL" : "PASS", "Permissions-Policy allows the microphone (voice search, voice notes)", pp || "not set");
        } catch (err) {
            out("FAIL", "Live site reachable", err.message);
        }
    }

    // 4. ClamAV
    if (!process.env.CLAMAV_HOST) out("PASS", "ClamAV", "CLAMAV_HOST not set: virus scanning is off and uploads go straight through (this is fine)");
    else {
        const r = await clamPing(process.env.CLAMAV_HOST, Number(process.env.CLAMAV_PORT) || 3310);
        out(r === "ok" ? "PASS" : "FAIL", "ClamAV reachable", r === "ok" ? "PONG" : `${r} (with CLAMAV_HOST set, every upload would be rejected with 502)`);
    }

    process.exit(failed ? 1 : 0);
})();

