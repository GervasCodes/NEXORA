const {
    DEFAULT_TIMEZONE,
    isValidDateString,
    resolveTimezone,
    todayInTimezone,
    seasonForDate,
    resolveHolidayTheme,
    resolveCelebration,
    zonedMidnight,
    NEW_YEAR_EVE_COUNTDOWN,
    CELEBRATION_DURATION_SECONDS,
    isTruthyFlag
} = require("../../../src/utils/holidayTheme");

const base = { enabled: true, mode: "auto", startDate: "", endDate: "", forcedOff: false };
const on = (today, overrides = {}) => resolveHolidayTheme({ ...base, today, ...overrides });

describe("seasonForDate / auto mode", () => {
    it.each([
        ["2026-11-30", null],
        ["2026-12-01", "christmas"],
        ["2026-12-25", "christmas"],
        ["2026-12-26", "christmas"],
        ["2026-12-30", "christmas"],
        ["2026-12-31", "newyear"],
        ["2027-01-01", "newyear"],
        ["2027-01-10", "newyear"],
        ["2027-01-11", null],
        ["2027-07-15", null]
    ])("%s -> %s", (date, expected) => {
        expect(seasonForDate(date)).toBe(expected);
    });

    it("rolls from the Christmas look to the New Year look and back to off across the year change", () => {
        expect(on("2026-12-30")).toMatchObject({ active: true, mode: "christmas", reason: "season" });
        expect(on("2026-12-31")).toMatchObject({ active: true, mode: "newyear", reason: "season" });
        expect(on("2027-01-01")).toMatchObject({ active: true, mode: "newyear" });
        expect(on("2027-01-10")).toMatchObject({ active: true, mode: "newyear" });
        expect(on("2027-01-11")).toEqual({ active: false, mode: null, reason: "outside_season" });
    });

    it("is off outside the season", () => {
        expect(on("2026-11-14")).toEqual({ active: false, mode: null, reason: "outside_season" });
    });
});

describe("manual modes", () => {
    it("shows the chosen theme whenever the switch is on and no dates are set", () => {
        expect(on("2026-11-14", { mode: "christmas" })).toMatchObject({ active: true, mode: "christmas", reason: "manual" });
        expect(on("2026-06-01", { mode: "newyear" })).toMatchObject({ active: true, mode: "newyear", reason: "manual" });
    });

    it("treats an unknown mode as auto", () => {
        expect(on("2026-12-10", { mode: "easter" })).toMatchObject({ active: true, mode: "christmas", reason: "season" });
        expect(on("2026-06-10", { mode: "easter" })).toMatchObject({ active: false });
    });
});

describe("switch and kill-switch", () => {
    it("is off when the switch is off", () => {
        expect(on("2026-12-25", { enabled: false })).toEqual({ active: false, mode: null, reason: "disabled" });
    });

    it("force-off beats everything", () => {
        expect(on("2026-12-25", { forcedOff: true })).toEqual({ active: false, mode: null, reason: "forced_off" });
        expect(on("2026-12-25", { forcedOff: true, mode: "christmas", enabled: true })).toMatchObject({ active: false });
    });
});

describe("date range", () => {
    it("is inclusive at both ends", () => {
        const range = { startDate: "2026-12-10", endDate: "2026-12-20" };
        expect(on("2026-12-09", range)).toEqual({ active: false, mode: null, reason: "before_window" });
        expect(on("2026-12-10", range)).toMatchObject({ active: true });
        expect(on("2026-12-20", range)).toMatchObject({ active: true });
        expect(on("2026-12-21", range)).toEqual({ active: false, mode: null, reason: "after_window" });
    });

    it("works across the December to January rollover", () => {
        const range = { startDate: "2026-12-20", endDate: "2027-01-12" };
        expect(on("2026-12-29", range)).toMatchObject({ active: true, mode: "christmas" });
        expect(on("2027-01-02", range)).toMatchObject({ active: true, mode: "newyear" });
        // inside the range but past the calendar's New Year season, auto has nothing to show
        expect(on("2027-01-11", range)).toMatchObject({ active: false, reason: "outside_season" });
        expect(on("2027-01-13", range)).toMatchObject({ active: false, reason: "after_window" });
    });

    it("a fixed mode runs for the whole range, even outside the calendar season", () => {
        const range = { startDate: "2027-01-01", endDate: "2027-01-10", mode: "newyear" };
        expect(on("2027-01-08", range)).toMatchObject({ active: true, mode: "newyear", reason: "manual" });
    });

    it("lets Christmas start early when auto has a November start date", () => {
        expect(on("2026-11-25", { startDate: "2026-11-20" })).toMatchObject({ active: true, mode: "christmas" });
        expect(on("2026-11-25")).toMatchObject({ active: false }); // no start date: calendar only
    });

    it("an open-ended side stays open", () => {
        expect(on("2026-12-15", { endDate: "2026-12-31" })).toMatchObject({ active: true });
        expect(on("2026-12-15", { startDate: "2026-12-01" })).toMatchObject({ active: true });
    });

    it("ignores a malformed date instead of crashing", () => {
        expect(on("2026-12-15", { startDate: "soon", endDate: "2026-02-30" })).toMatchObject({ active: true });
    });
});

describe("todayInTimezone", () => {
    it("uses the platform time zone, so New Year starts at midnight in Dar es Salaam", () => {
        const instant = new Date("2026-12-31T21:30:00Z"); // 00:30 on 1 Jan in UTC+3
        expect(todayInTimezone(instant, "Africa/Dar_es_Salaam")).toBe("2027-01-01");
        expect(todayInTimezone(instant, "UTC")).toBe("2026-12-31");
    });

    it("falls back to the default zone for a missing or invalid zone name", () => {
        expect(resolveTimezone(undefined)).toBe(DEFAULT_TIMEZONE);
        expect(resolveTimezone("Not/AZone")).toBe(DEFAULT_TIMEZONE);
        expect(todayInTimezone(new Date("2026-12-31T21:30:00Z"), "Not/AZone")).toBe("2027-01-01");
    });
});

describe("isValidDateString / isTruthyFlag", () => {
    it("accepts only real calendar dates", () => {
        expect(isValidDateString("2026-12-25")).toBe(true);
        expect(isValidDateString("2028-02-29")).toBe(true);
        expect(isValidDateString("2027-02-29")).toBe(false);
        expect(isValidDateString("2026-13-01")).toBe(false);
        expect(isValidDateString("25/12/2026")).toBe(false);
        expect(isValidDateString("")).toBe(false);
        expect(isValidDateString(null)).toBe(false);
    });

    it("reads env-style flags", () => {
        ["true", "TRUE", "1", "yes", "on", " true "].forEach((v) => expect(isTruthyFlag(v)).toBe(true));
        ["false", "0", "", undefined, "off", "no"].forEach((v) => expect(isTruthyFlag(v)).toBe(false));
    });
});


describe("zonedMidnight", () => {
    it("is 21:00 UTC the evening before for Dar es Salaam (UTC+3, no daylight saving)", () => {
        expect(zonedMidnight("2027-01-01", "Africa/Dar_es_Salaam").toISOString()).toBe("2026-12-31T21:00:00.000Z");
    });
    it("is plain midnight in UTC and falls back to the platform zone for a bad name", () => {
        expect(zonedMidnight("2027-01-01", "UTC").toISOString()).toBe("2027-01-01T00:00:00.000Z");
        expect(zonedMidnight("2027-01-01", "Not/AZone").toISOString()).toBe("2026-12-31T21:00:00.000Z");
    });
    it("handles a zone behind UTC across the year change", () => {
        expect(zonedMidnight("2027-01-01", "America/New_York").toISOString()).toBe("2027-01-01T05:00:00.000Z");
    });
});

describe("resolveCelebration (31 Dec countdown, 1-10 Jan celebration)", () => {
    const tz = "Africa/Dar_es_Salaam";
    const live = { active: true, mode: "newyear", timezone: tz };

    it("keeps the countdown decision in one constant, on by default", () => {
        expect(NEW_YEAR_EVE_COUNTDOWN).toBe(true);
        expect(CELEBRATION_DURATION_SECONDS).toBe(60);
    });

    it("counts down on 31 Dec towards midnight of the NEXT year", () => {
        expect(resolveCelebration({ ...live, today: "2026-12-31" })).toEqual({
            phase: "countdown", year: 2027, startsAt: "2026-12-31T21:00:00.000Z"
        });
    });

    it("is the celebration phase from 1 to 10 Jan, with the same midnight", () => {
        for (const day of ["2027-01-01", "2027-01-05", "2027-01-10"]) {
            expect(resolveCelebration({ ...live, today: day })).toEqual({
                phase: "celebration", year: 2027, startsAt: "2026-12-31T21:00:00.000Z"
            });
        }
    });

    it("has no phase before 31 Dec, after 10 Jan, for Christmas, when inactive, or when switched off", () => {
        const none = { phase: null, year: null, startsAt: null };
        expect(resolveCelebration({ ...live, today: "2026-12-30" })).toEqual(none);
        expect(resolveCelebration({ ...live, today: "2027-01-11" })).toEqual(none);
        expect(resolveCelebration({ ...live, mode: "christmas", today: "2027-01-02" })).toEqual(none);
        expect(resolveCelebration({ ...live, active: false, today: "2027-01-02" })).toEqual(none);
        expect(resolveCelebration({ ...live, enabled: false, today: "2027-01-02" })).toEqual(none);
    });

    it("is stopped by the kill switch because the theme is inactive then", () => {
        const theme = resolveHolidayTheme({ ...base, forcedOff: true, today: "2027-01-01" });
        expect(resolveCelebration({ ...theme, today: "2027-01-01", timezone: tz }).phase).toBeNull();
    });
});
