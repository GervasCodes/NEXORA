const { ageFromDateOfBirth } = require("../../../src/utils/age");
const { needsAgeVerification, isOpenWithoutAge } = require("../../../src/middleware/ageGate");

describe("age of consent", () => {
    const now = new Date("2026-12-25T10:00:00Z");

    it("counts whole years, turning 18 on the birthday", () => {
        expect(ageFromDateOfBirth("2008-12-25", now)).toBe(18);
        expect(ageFromDateOfBirth("2008-12-26", now)).toBe(17);
    });

    it("rejects impossible dates", () => {
        for (const bad of ["2001-02-30", "2030-01-01", "1800-01-01", "25/12/2000", "", undefined]) {
            expect(ageFromDateOfBirth(bad, now)).toBeNull();
        }
    });

    it("gates only accounts read with an empty verification", () => {
        expect(needsAgeVerification({ age_verified_at: null })).toBe(true);
        expect(needsAgeVerification({ age_verified_at: new Date() })).toBe(false);
    });

    it("keeps only the few needed routes open", () => {
        expect(isOpenWithoutAge("GET", "/api/v1/auth/me")).toBe(true);
        expect(isOpenWithoutAge("POST", "/api/v1/auth/age-verification")).toBe(true);
        expect(isOpenWithoutAge("DELETE", "/api/v1/account")).toBe(true);
        expect(isOpenWithoutAge("GET", "/api/v1/orders")).toBe(false);
        expect(isOpenWithoutAge("POST", "/api/v1/chat/conversations?x=/api/v1/auth/me")).toBe(false);
    });
});
