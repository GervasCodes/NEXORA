// Age of consent for using NEXORA. 18 is the age of majority in Tanzania.
const MINIMUM_AGE = 18;
const OLDEST_AGE = 120;

// Today's calendar date in Tanzania as [year, month, day] (UTC+3, no daylight saving).
const todayInDar = (now = new Date()) => {
    const d = new Date(now.getTime() + 3 * 60 * 60 * 1000);
    return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
};

// Whole years for a "YYYY-MM-DD" string, or null when it is not a real, plausible date.
const ageFromDateOfBirth = (value, now = new Date()) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
    if (!match) return null;
    const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const check = new Date(Date.UTC(year, month - 1, day));
    if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
    const [ty, tm, td] = todayInDar(now);
    const age = ty - year - (tm < month || (tm === month && td < day) ? 1 : 0);
    return age < 0 || age > OLDEST_AGE ? null : age;
};

module.exports = { MINIMUM_AGE, ageFromDateOfBirth };
