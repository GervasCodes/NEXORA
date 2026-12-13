const settingsService = require("../settings/settings.service");
const {
    resolveHolidayTheme,
    resolveCelebration,
    CELEBRATION_DURATION_SECONDS,
    resolveTimezone,
    todayInTimezone,
    isTruthyFlag
} = require("../../utils/holidayTheme");

// Full status, for the admin Settings page: whether the theme is on today, which
// mode, and why. HOLIDAY_THEME_FORCE_OFF=true wins over everything the admin
// has saved (kill-switch). settingsService.getAll() is already cached briefly
// and invalidated whenever an admin saves.
exports.getStatus = async ({ now = new Date() } = {}) => {
    const settings = await settingsService.getAll();
    const timezone = resolveTimezone(process.env.HOLIDAY_THEME_TIMEZONE);
    const today = todayInTimezone(now, timezone);
    const forcedOff = isTruthyFlag(process.env.HOLIDAY_THEME_FORCE_OFF);

    const result = resolveHolidayTheme({
        enabled: settings.holiday_theme_enabled === true || settings.holiday_theme_enabled === "true",
        mode: settings.holiday_theme_mode,
        startDate: settings.holiday_theme_start_date,
        endDate: settings.holiday_theme_end_date,
        forcedOff,
        today
    });

    // The New Year celebration follows the theme (so the kill switch, the on/off
    // switch and the date window all stop it) and has its own admin switch.
    const celebrationEnabled = !(settings.holiday_celebration_enabled === false || settings.holiday_celebration_enabled === "false");
    const celebration = resolveCelebration({ ...result, today, timezone, enabled: celebrationEnabled });

    return { ...result, forcedOff, today, timezone, celebrationEnabled, celebration };
};

// What visitors get: whether the theme is active and which one, plus, only
// during the New Year window, what the celebration needs (phase, year, the
// instant of midnight and the server's clock so the device clock does not
// matter). No admin detail, no reasons.
exports.getPublicStatus = async (options) => {
    const now = options?.now || new Date();
    const status = await exports.getStatus({ ...options, now });
    const data = { active: status.active, mode: status.active ? status.mode : null };
    if (status.celebration.phase) {
        data.celebration = {
            phase: status.celebration.phase,
            year: status.celebration.year,
            startsAt: status.celebration.startsAt,
            serverTime: now.toISOString(),
            durationSeconds: CELEBRATION_DURATION_SECONDS
        };
    }
    return data;
};
