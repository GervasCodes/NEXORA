// Phase 2: pure rules for the New Year countdown and celebration. No React, no
// network, so every date case can be tested. The server decides WHEN the New
// Year window is (backend/src/utils/holidayTheme.js: resolveCelebration) and
// sends { phase, year, startsAt, serverTime, durationSeconds }; this file turns
// that plus "now" into what the screen should do.
//
// Time: `startsAt` is the real instant of midnight on 1 January in the
// PLATFORM time zone (Africa/Dar_es_Salaam), and the device clock is corrected
// by the server's clock at fetch time, so a phone set to another zone or a
// wrong clock still celebrates at Tanzanian midnight.

export const CELEBRATION_MS = 60 * 1000;
const PLAYED_PREFIX = "nexora_newyear_celebration:";
const BANNER_PREFIX = "nexora_newyear_banner:";

// ---- once per device per year (same try/catch storage pattern as seasonKey) ----
const read = (key) => {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
};
const write = (key, value) => {
    try {
        localStorage.setItem(key, value);
    } catch {
        /* storage unavailable (private mode): the choice lasts until reload */
    }
};

export const playedKey = (year) => `${PLAYED_PREFIX}${year}`;
export const bannerKey = (year) => `${BANNER_PREFIX}${year}`;
export const hasPlayed = (year) => read(playedKey(year)) === "1";
export const markPlayed = (year) => write(playedKey(year), "1");
export const isBannerClosed = (year) => read(bannerKey(year)) === "1";
export const closeBanner = (year) => write(bannerKey(year), "1");

// ---- clock ----
export const serverOffsetMs = (serverTime, deviceNow = Date.now()) => {
    const t = Date.parse(serverTime);
    return Number.isFinite(t) ? t - deviceNow : 0;
};

export const parseCelebration = (raw, deviceNow = Date.now()) => {
    if (!raw || (raw.phase !== "countdown" && raw.phase !== "celebration")) return null;
    const startsAtMs = Date.parse(raw.startsAt);
    const year = Number(raw.year);
    if (!Number.isFinite(startsAtMs) || !Number.isInteger(year)) return null;
    return {
        phase: raw.phase,
        year,
        startsAtMs,
        offsetMs: serverOffsetMs(raw.serverTime, deviceNow),
        durationMs: Number.isFinite(Number(raw.durationSeconds)) ? Number(raw.durationSeconds) * 1000 : CELEBRATION_MS
    };
};

// "HH:MM:SS" for a countdown (hours can pass 24 only if someone shows it early).
export const formatCountdown = (ms) => {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
};

// What should be on screen?
//   "none"       nothing
//   "countdown"  the countdown banner (still a plain text banner under
//                reduced motion / Data Saver)
//   "play"       start the full-screen celebration now
//   "greeting"   the static greeting banner (reduced motion / Data Saver, or
//                it has already been shown this year and is not wanted again)
//
// nowMs is the corrected platform "now". `played` = this device already ran
// the celebration for this year. `suppressed` = reduced motion or Data Saver.
export const decideCelebration = ({ celebration, nowMs, played, suppressed, dismissed = false, bannerClosed = false }) => {
    if (!celebration || dismissed) return "none";
    if (nowMs < celebration.startsAtMs) return "countdown";
    // From midnight on (and for the rest of the 1-10 Jan window):
    if (suppressed) return bannerClosed ? "none" : "greeting";
    return played ? "none" : "play";
};
