// Mirrors backend/src/utils/age.js. The server makes the decision; this is for form feedback.
export const MINIMUM_AGE = 18;

export const ageFromDateOfBirth = (value, now = new Date()) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
    if (!match) return null;
    const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const check = new Date(Date.UTC(year, month - 1, day));
    if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
    const dar = new Date(now.getTime() + 3 * 60 * 60 * 1000);
    const [ty, tm, td] = [dar.getUTCFullYear(), dar.getUTCMonth() + 1, dar.getUTCDate()];
    const age = ty - year - (tm < month || (tm === month && td < day) ? 1 : 0);
    return age < 0 || age > 120 ? null : age;
};
