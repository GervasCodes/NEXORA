const { createMemoryTtlCache } = require("../../../src/utils/memoryTtlCache");

describe("memoryTtlCache", () => {
    let clock;
    const now = () => clock;
    beforeEach(() => {
        clock = 1000;
        process.env.MEMORY_CACHE_IN_TESTS = "true";
    });
    afterAll(() => {
        delete process.env.MEMORY_CACHE_IN_TESTS;
    });

    it("serves a cached value until the TTL passes, then refetches", async () => {
        const cache = createMemoryTtlCache({ ttlMs: 5000, now });
        const fetchFn = jest.fn().mockResolvedValueOnce("a").mockResolvedValueOnce("b");
        expect(await cache.getOrFetch("k", fetchFn)).toBe("a");
        clock += 4999;
        expect(await cache.getOrFetch("k", fetchFn)).toBe("a");
        clock += 2;
        expect(await cache.getOrFetch("k", fetchFn)).toBe("b");
        expect(fetchFn).toHaveBeenCalledTimes(2);
    });

    it("shares one in-flight fetch between simultaneous callers", async () => {
        const cache = createMemoryTtlCache({ ttlMs: 5000, now });
        let release;
        const fetchFn = jest.fn(() => new Promise((resolve) => { release = () => resolve("v"); }));
        const calls = [cache.getOrFetch("k", fetchFn), cache.getOrFetch("k", fetchFn), cache.getOrFetch("k", fetchFn)];
        release();
        expect(await Promise.all(calls)).toEqual(["v", "v", "v"]);
        expect(fetchFn).toHaveBeenCalledTimes(1);
    });

    it("invalidate() forces the next read to hit the source", async () => {
        const cache = createMemoryTtlCache({ ttlMs: 5000, now });
        const fetchFn = jest.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2);
        await cache.getOrFetch("k", fetchFn);
        cache.invalidate("k");
        expect(await cache.getOrFetch("k", fetchFn)).toBe(2);
    });

    it("never caches a failed fetch", async () => {
        const cache = createMemoryTtlCache({ ttlMs: 5000, now });
        const fetchFn = jest.fn().mockRejectedValueOnce(new Error("db down")).mockResolvedValueOnce("ok");
        await expect(cache.getOrFetch("k", fetchFn)).rejects.toThrow("db down");
        expect(await cache.getOrFetch("k", fetchFn)).toBe("ok");
    });

    it("caches an undefined result (account not found) without refetching", async () => {
        const cache = createMemoryTtlCache({ ttlMs: 5000, now });
        const fetchFn = jest.fn().mockResolvedValue(undefined);
        await cache.getOrFetch("k", fetchFn);
        await cache.getOrFetch("k", fetchFn);
        expect(fetchFn).toHaveBeenCalledTimes(1);
    });

    it("evicts the oldest entry when full", async () => {
        const cache = createMemoryTtlCache({ ttlMs: 5000, maxEntries: 2, now });
        await cache.getOrFetch("a", async () => 1);
        await cache.getOrFetch("b", async () => 2);
        await cache.getOrFetch("c", async () => 3);
        expect(cache.size()).toBe(2);
    });

    it("is bypassed under NODE_ENV=test unless explicitly enabled", async () => {
        delete process.env.MEMORY_CACHE_IN_TESTS;
        const cache = createMemoryTtlCache({ ttlMs: 5000, now });
        const fetchFn = jest.fn().mockResolvedValue("x");
        await cache.getOrFetch("k", fetchFn);
        await cache.getOrFetch("k", fetchFn);
        expect(fetchFn).toHaveBeenCalledTimes(2);
    });
});
