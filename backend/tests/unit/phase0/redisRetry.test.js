jest.mock("ioredis", () => jest.fn());
const { retryDelay } = require("../../../src/config/redis");

describe("redis retryDelay", () => {
    it("never gives up (always returns a number, never null)", () => {
        for (const attempt of [1, 5, 6, 20, 1000]) {
            expect(typeof retryDelay(attempt)).toBe("number");
        }
    });

    it("grows then stays capped (15 s plus jitter)", () => {
        expect(retryDelay(1)).toBeLessThan(1000);
        expect(retryDelay(50)).toBeLessThanOrEqual(15250);
        expect(retryDelay(50)).toBeGreaterThanOrEqual(15000);
    });
});
