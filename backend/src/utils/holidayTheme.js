"use strict";

// Pure date/mode logic for the holiday theme (Christmas + New Year), kept free
// of the database and of "now" so it can be tested for any date, including the
// December -> January rollover. The settings that feed it live in
// platform_settings (holiday_theme_*), see settings.service.js.
//
// Modes
//   "christmas" / "newyear"  a manual choice: shows that theme whenever the
//                            switch is on (and inside the date range, if one is set).
//   "auto"                   follows the calendar:
//                              Dec 1  - Dec 30  -> christmas
//                              Dec 31           -> newyear (only while NEW_YEAR_EVE_COUNTDOWN
//                                                  is true: the countdown to midnight)
//                              Jan 1  - Jan 10  -> newyear
//                            and is off the rest of the year. If a start date
//                            is set in November, Christmas may begin early.
//
// Date range (optional, inclusive, YYYY-MM-DD): the theme is only active between
// start_date and end_date. A blank side is open-ended.
//
// "Today" is evaluated in the platform's time zone, not the server's, so New
// Year changes over at midnight in Tanzania even when the server runs on UTC.

const DEFAULT_TIMEZONE = "Africa/Dar_es_Salaam";
const HOLIDAY_MODES = ["auto", "christmas", "newyear"];
// Phase 2 decision (one place to change it): on 31 December the storefront
// shows the New Year look plus a countdown banner to midnight, which hands over
// to the New Year celebration at 00:00 on 1 January (platform time zone). Set
// to false to restore the old behaviour of showing nothing on 31 December.
const NEW_YEAR_EVE_COUNTDOWN = true;
// How long the full-screen celebration plays before it closes itself.
const CELEBRATION_DURATION_SECONDS = 60;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const isValidDateString = (value) => {
    if (typeof value !== "string") return false;
    const match = DATE_PATTERN.exec(value);
    if (!match) return false;
    const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

// Falls back to the default for a missing or unrecognised zone name.
const resolveTimezone = (timezone) => {
    if (!timezone) return DEFAULT_TIMEZONE;
    try {
        new Intl.DateTimeFormat("en-US", { timeZone: timezone });
        return timezone;
    } catch {
        return DEFAULT_TIMEZONE;
    }
};

// "YYYY-MM-DD" for the given instant in the given zone.
const todayInTimezone = (now = new Date(), timezone) => {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: resolveTimezone(timezone),
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(now);
    const pick = (type) => parts.find((p) => p.type === type).value;
    return `${pick("year")}-${pick("month")}-${pick("day")}`;
};

// The calendar's own season for a date, or null outside it.
const seasonForDate = (dateString) => {
    const [, month, day] = dateString.split("-").map(Number);
    if (month === 12 && day <= 30) return "christmas";
    if (month === 12 && day === 31 && NEW_YEAR_EVE_COUNTDOWN) return "newyear";
    if (month === 1 && day <= 10) return "newyear";
    return null;
};

// Offset (ms) of a zone from UTC at a given instant, e.g. +3h for Dar es Salaam.
const zoneOffsetMs = (instant, timezone) => {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: resolveTimezone(timezone),
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
    }).formatToParts(instant);
    const n = (type) => Number(parts.find((p) => p.type === type).value);
    const asUtc = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second"));
    return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
};

// The real instant at which a calendar date ("YYYY-MM-DD") starts (00:00:00)
// in the given zone. Two passes so a zone that changes offset that day still
// lands correctly.
const zonedMidnight = (dateString, timezone) => {
    const [year, month, day] = dateString.split("-").map(Number);
    const wallClock = Date.UTC(year, month - 1, day);
    let instant = wallClock - zoneOffsetMs(new Date(wallClock), timezone);
    instant = wallClock - zoneOffsetMs(new Date(instant), timezone);
    return new Date(instant);
};

// Where the New Year celebration stands for a resolved theme + date.
//   "countdown"    31 Dec: show the countdown to midnight
//   "celebration"  1-10 Jan: the celebration may play (once per device and year)
//   null           anything else, and always null when the theme is not active
//                  or is not the New Year look (so HOLIDAY_THEME_FORCE_OFF,
//                  the on/off switch and the date window all stop it)
// `startsAt` is the real instant of midnight on 1 January, so clients can
// count down without trusting the device's time zone.
const resolveCelebration = ({ active, mode, today, timezone, enabled = true }) => {
    const none = { phase: null, year: null, startsAt: null };
    if (!active || !enabled || mode !== "newyear") return none;
    const [year, month, day] = today.split("-").map(Number);
    if (month === 12 && day === 31 && NEW_YEAR_EVE_COUNTDOWN) {
        return { phase: "countdown", year: year + 1, startsAt: zonedMidnight(`${year + 1}-01-01`, timezone).toISOString() };
    }
    if (month === 1 && day <= 10) {
        return { phase: "celebration", year, startsAt: zonedMidnight(`${year}-01-01`, timezone).toISOString() };
    }
    return none;
};

const monthOf = (dateString) => Number(dateString.split("-")[1]);

// -> { active, mode, reason }. `mode` is null when inactive. `reason` explains
// the outcome (shown to admins): forced_off | disabled | before_window |
// after_window | outside_season | manual | season.
const resolveHolidayTheme = ({ enabled, mode, startDate, endDate, forcedOff = false, today }) => {
    const inactive = (reason) => ({ active: false, mode: null, reason });

    if (forcedOff) return inactive("forced_off");
    if (!enabled) return inactive("disabled");

    const start = isValidDateString(startDate) ? startDate : "";
    const end = isValidDateString(endDate) ? endDate : "";
    if (start && today < start) return inactive("before_window");
    if (end && today > end) return inactive("after_window");

    const chosen = HOLIDAY_MODES.includes(mode) ? mode : "auto";
    if (chosen !== "auto") return { active: true, mode: chosen, reason: "manual" };

    const season = seasonForDate(today);
    if (season) return { active: true, mode: season, reason: "season" };

    // An admin-set start date in November lets Christmas begin early.
    if (start && monthOf(today) === 11) return { active: true, mode: "christmas", reason: "season" };

    return inactive("outside_season");
};

const isTruthyFlag = (value) => ["true", "1", "yes", "on"].includes(String(value ?? "").trim().toLowerCase());

module.exports = {
    DEFAULT_TIMEZONE,
    NEW_YEAR_EVE_COUNTDOWN,
    CELEBRATION_DURATION_SECONDS,
    zonedMidnight,
    resolveCelebration,
    HOLIDAY_MODES,
    isValidDateString,
    resolveTimezone,
    todayInTimezone,
    seasonForDate,
    resolveHolidayTheme,
    isTruthyFlag
};
