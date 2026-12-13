process.env.MEMORY_CACHE_IN_TESTS = "true";
let mockClient = null;
jest.mock("../../../src/config/redis", () => ({ getClient: () => mockClient }));
const cache = require("../../../src/utils/cache");

describe("cache.getOrSet without a usable Redis", () => {
    afterAll(() => {
        delete process.env.MEMORY_CACHE_IN_TESTS;
    });

    it("falls back to an in-process cache when Redis is not configured", async () => {
        mockClient = null;
        const fetchFn = jest.fn().mockResolvedValue([1, 2]);
        await cache.getOrSet("t-ns-a", "k", fetchFn);
        await cache.getOrSet("t-ns-a", "k", fetchFn);
        expect(fetchFn).toHaveBeenCalledTimes(1);
    });

    it("does the same while Redis is reconnecting, without touching the client", async () => {
        mockClient = { status: "reconnecting", get: jest.fn(), set: jest.fn(), incr: jest.fn() };
        const fetchFn = jest.fn().mockResolvedValue("x");
        await cache.getOrSet("t-ns-b", "k", fetchFn);
        await cache.getOrSet("t-ns-b", "k", fetchFn);
        expect(fetchFn).toHaveBeenCalledTimes(1);
        expect(mockClient.get).not.toHaveBeenCalled();
    });

    it("bumpVersion makes the next read fetch fresh data", async () => {
        mockClient = null;
        const fetchFn = jest.fn().mockResolvedValueOnce("old").mockResolvedValueOnce("new");
        expect(await cache.getOrSet("t-ns-c", "k", fetchFn)).toBe("old");
        await cache.bumpVersion("t-ns-c");
        expect(await cache.getOrSet("t-ns-c", "k", fetchFn)).toBe("new");
    });

    it("does not keep a result the caller rejected via shouldCache", async () => {
        mockClient = null;
        const fetchFn = jest.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true });
        const keep = (r) => r.ok;
        await cache.getOrSet("t-ns-d", "k", fetchFn, 30, keep);
        await new Promise((r) => setTimeout(r, 5));
        expect((await cache.getOrSet("t-ns-d", "k", fetchFn, 30, keep)).ok).toBe(true);
    });

    it("uses Redis when it is ready", async () => {
        mockClient = {
            status: "ready",
            get: jest.fn().mockResolvedValue(JSON.stringify("from-redis")),
            set: jest.fn(),
            incr: jest.fn()
        };
        const fetchFn = jest.fn();
        expect(await cache.getOrSet("t-ns-e", "k", fetchFn)).toBe("from-redis");
        expect(fetchFn).not.toHaveBeenCalled();
    });
});
