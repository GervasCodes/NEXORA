const mapLimit = require("../../../src/utils/mapLimit");

describe("mapLimit", () => {
    it("keeps the original order of results", async () => {
        const out = await mapLimit([30, 10, 20], 2, async (ms) => {
            await new Promise((r) => setTimeout(r, ms));
            return ms;
        });
        expect(out).toEqual([30, 10, 20]);
    });

    it("never runs more than `limit` at once", async () => {
        let running = 0;
        let peak = 0;
        await mapLimit(Array.from({ length: 10 }), 3, async () => {
            running += 1;
            peak = Math.max(peak, running);
            await new Promise((r) => setTimeout(r, 5));
            running -= 1;
        });
        expect(peak).toBeLessThanOrEqual(3);
        expect(peak).toBeGreaterThan(1);
    });

    it("handles an empty list and propagates errors", async () => {
        expect(await mapLimit([], 2, async () => 1)).toEqual([]);
        await expect(mapLimit([1, 2], 2, async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    });
});
