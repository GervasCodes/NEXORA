process.env.MEMORY_CACHE_IN_TESTS = "true";
const accountStatusCache = require("../../../src/modules/auth/accountStatusCache");

describe("accountStatusCache", () => {
    beforeEach(() => accountStatusCache.clear());
    afterAll(() => {
        delete process.env.MEMORY_CACHE_IN_TESTS;
    });

    it("reads each account once within the TTL", async () => {
        const fetchFn = jest.fn().mockResolvedValue({ is_active: 1, token_version: 0 });
        await accountStatusCache.get(7, fetchFn);
        await accountStatusCache.get(7, fetchFn);
        expect(fetchFn).toHaveBeenCalledTimes(1);
    });

    it("keeps accounts separate", async () => {
        const fetchFn = jest.fn().mockImplementation(async () => ({ is_active: 1 }));
        await accountStatusCache.get(1, fetchFn);
        await accountStatusCache.get(2, fetchFn);
        expect(fetchFn).toHaveBeenCalledTimes(2);
    });

    it("a suspension (invalidate) is seen on the very next read", async () => {
        const fetchFn = jest.fn()
            .mockResolvedValueOnce({ is_active: 1, suspended_at: null })
            .mockResolvedValueOnce({ is_active: 0, suspended_at: "2026-12-12" });
        expect((await accountStatusCache.get(9, fetchFn)).is_active).toBe(1);
        accountStatusCache.invalidate(9);
        expect((await accountStatusCache.get(9, fetchFn)).is_active).toBe(0);
    });

    it("ignores invalidate() with no id", () => {
        expect(() => accountStatusCache.invalidate(undefined)).not.toThrow();
    });
});
