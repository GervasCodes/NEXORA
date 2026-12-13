process.env.MEMORY_CACHE_IN_TESTS = "true";
jest.mock("../../../src/config/redis", () => ({ getClient: () => null, isConfigured: () => false }));
const aiResultCache = require("../../../src/utils/aiResultCache");

describe("aiResultCache.cachedCall", () => {
    beforeEach(() => aiResultCache._memory.clear());
    afterAll(() => {
        delete process.env.MEMORY_CACHE_IN_TESTS;
    });

    const args = (compute, extra = "facts") => ({ feature: "recommend", scope: 5, extra, ttlSeconds: 86400, compute });

    it("calls the model once for the same shopper, same facts, same day", async () => {
        const compute = jest.fn().mockResolvedValue({ text: "why", truncated: false });
        await aiResultCache.cachedCall(args(compute));
        await aiResultCache.cachedCall(args(compute));
        await aiResultCache.cachedCall(args(compute));
        expect(compute).toHaveBeenCalledTimes(1);
    });

    it("calls again when the facts the wording depends on change", async () => {
        const compute = jest.fn().mockResolvedValue({ text: "why" });
        await aiResultCache.cachedCall(args(compute, "list A"));
        await aiResultCache.cachedCall(args(compute, "list B"));
        expect(compute).toHaveBeenCalledTimes(2);
    });

    it("does not share one shopper's answer with another", async () => {
        const compute = jest.fn().mockResolvedValue({ text: "why" });
        await aiResultCache.cachedCall({ ...args(compute), scope: 1 });
        await aiResultCache.cachedCall({ ...args(compute), scope: 2 });
        expect(compute).toHaveBeenCalledTimes(2);
    });

    it("remembers a fallback only briefly, not for the full TTL", async () => {
        let t = 1_000_000;
        const realNow = Date.now;
        Date.now = () => t;
        try {
            const compute = jest.fn()
                .mockResolvedValueOnce({ text: null, unavailableReason: "GLOBAL_DAILY_CAP" })
                .mockResolvedValueOnce({ text: "ok" });
            // Own key: the shared in-process cache underneath persists between tests.
            await aiResultCache.cachedCall(args(compute, "fallback-case"));
            await aiResultCache.cachedCall(args(compute, "fallback-case"));
            expect(compute).toHaveBeenCalledTimes(1);
            t += 61_000;
            const third = await aiResultCache.cachedCall(args(compute, "fallback-case"));
            expect(compute).toHaveBeenCalledTimes(2);
            expect(third.text).toBe("ok");
        } finally {
            Date.now = realNow;
        }
    });
});
