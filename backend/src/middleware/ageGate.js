// Requests an account that has not yet verified its age may still make: find out who it is,
// verify, sign out, read notification counts are deliberately NOT here. Deleting the account and
// asking for help stay open so nobody is locked out of their data-protection rights.
const OPEN = [
    ["GET", /^\/api\/v1\/auth\/(me|csrf)\/?$/],
    ["POST", /^\/api\/v1\/auth\/(age-verification|logout)\/?$/],
    ["DELETE", /^\/api\/v1\/account\/?$/],
    ["GET", /^\/api\/v1\/support(\/|$)/],
    ["POST", /^\/api\/v1\/support(\/|$)/]
];

// `age_verified_at === null` means the column was read and is empty.
const needsAgeVerification = (status) => status.age_verified_at === null;

const isOpenWithoutAge = (method, url) => {
    const path = String(url || "").split("?")[0];
    return OPEN.some(([m, pattern]) => m === method && pattern.test(path));
};

module.exports = { needsAgeVerification, isOpenWithoutAge };
