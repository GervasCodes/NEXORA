import { describe, it, expect, beforeEach } from "vitest";
import {
    CELEBRATION_MS, parseCelebration, serverOffsetMs, formatCountdown, decideCelebration,
    hasPlayed, markPlayed, isBannerClosed, closeBanner, playedKey
} from "../../src/utils/celebration";

// Midnight 1 Jan 2027 in Dar es Salaam = 21:00 UTC on 31 Dec 2026
const MIDNIGHT = Date.parse("2026-12-31T21:00:00.000Z");
const raw = (over = {}) => ({
    phase: "countdown", year: 2027, startsAt: "2026-12-31T21:00:00.000Z",
    serverTime: "2026-12-31T20:00:00.000Z", durationSeconds: 60, ...over
});

describe("parseCelebration", () => {
    it("reads the server block and the clock offset", () => {
        const deviceNow = Date.parse("2026-12-31T20:05:00.000Z"); // device 5 min fast
        const c = parseCelebration(raw(), deviceNow);
        expect(c).toMatchObject({ phase: "countdown", year: 2027, startsAtMs: MIDNIGHT, durationMs: 60000 });
        expect(c.offsetMs).toBe(-5 * 60 * 1000);
    });
    it("rejects missing or malformed data", () => {
        expect(parseCelebration(null)).toBeNull();
        expect(parseCelebration({ phase: "other" })).toBeNull();
        expect(parseCelebration(raw({ startsAt: "nope" }))).toBeNull();
        expect(parseCelebration(raw({ year: "x" }))).toBeNull();
    });
    it("falls back to 60 s and a zero offset", () => {
        const c = parseCelebration(raw({ durationSeconds: undefined, serverTime: undefined }));
        expect(c.durationMs).toBe(CELEBRATION_MS);
        expect(c.offsetMs).toBe(0);
        expect(serverOffsetMs("garbage")).toBe(0);
    });
});

describe("formatCountdown", () => {
    it.each([[0, "00:00:00"], [-5000, "00:00:00"], [1, "00:00:01"], [61000, "00:01:01"], [3600000 + 5000, "01:00:05"], [86399000, "23:59:59"]])("%i ms -> %s", (ms, text) => {
        expect(formatCountdown(ms)).toBe(text);
    });
});

describe("decideCelebration", () => {
    const celebration = parseCelebration(raw(), Date.parse(raw().serverTime));
    const base = { celebration, played: false, suppressed: false, dismissed: false, bannerClosed: false };

    it("counts down before midnight, for everyone who has not turned decorations off", () => {
        expect(decideCelebration({ ...base, nowMs: MIDNIGHT - 1000 })).toBe("countdown");
        expect(decideCelebration({ ...base, nowMs: MIDNIGHT - 1000, suppressed: true })).toBe("countdown");
    });
    it("plays at midnight, and on a later first open, until it has played", () => {
        expect(decideCelebration({ ...base, nowMs: MIDNIGHT })).toBe("play");
        expect(decideCelebration({ ...base, nowMs: MIDNIGHT + 3 * 86400000 })).toBe("play");
        expect(decideCelebration({ ...base, nowMs: MIDNIGHT + 1000, played: true })).toBe("none");
    });
    it("never plays under reduced motion or Data Saver: a static greeting instead, until closed", () => {
        expect(decideCelebration({ ...base, nowMs: MIDNIGHT + 1000, suppressed: true })).toBe("greeting");
        expect(decideCelebration({ ...base, nowMs: MIDNIGHT + 1000, suppressed: true, played: true })).toBe("greeting");
        expect(decideCelebration({ ...base, nowMs: MIDNIGHT + 1000, suppressed: true, bannerClosed: true })).toBe("none");
    });
    it("shows nothing without server data or when the visitor turned decorations off", () => {
        expect(decideCelebration({ ...base, celebration: null, nowMs: MIDNIGHT })).toBe("none");
        expect(decideCelebration({ ...base, nowMs: MIDNIGHT - 5, dismissed: true })).toBe("none");
    });
    it("uses the corrected platform clock, so a wrong device clock does not move midnight", () => {
        const slowDevice = parseCelebration(raw({ serverTime: "2026-12-31T20:59:00.000Z" }), Date.parse("2026-12-31T20:00:00.000Z"));
        // device says 20:00:30 but the server clock is 59 minutes ahead of it
        const nowMs = Date.parse("2026-12-31T20:00:30.000Z") + slowDevice.offsetMs;
        expect(decideCelebration({ ...base, celebration: slowDevice, nowMs })).toBe("countdown");
        expect(decideCelebration({ ...base, celebration: slowDevice, nowMs: nowMs + 31000 })).toBe("play");
    });
});

describe("once per device per year", () => {
    beforeEach(() => localStorage.clear());
    it("remembers per year", () => {
        expect(hasPlayed(2027)).toBe(false);
        markPlayed(2027);
        expect(hasPlayed(2027)).toBe(true);
        expect(hasPlayed(2028)).toBe(false);
        expect(localStorage.getItem(playedKey(2027))).toBe("1");
    });
    it("keeps the banner choice separate from the played flag", () => {
        closeBanner(2027);
        expect(isBannerClosed(2027)).toBe(true);
        expect(hasPlayed(2027)).toBe(false);
    });
    it("survives storage that throws", () => {
        const original = Storage.prototype.getItem;
        Storage.prototype.getItem = () => { throw new Error("blocked"); };
        expect(hasPlayed(2027)).toBe(false);
        Storage.prototype.getItem = original;
    });
});
