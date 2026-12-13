import { describe, it, expect, vi, beforeEach } from "vitest";

const mockGet = vi.fn();
vi.mock("../../src/api/client", () => ({ default: { get: (...a) => mockGet(...a) } }));

import { getHomeSection, loadHomeBootstrap, _resetHomeBootstrap } from "../../src/utils/homeBootstrap";

const bundle = {
    departments: [{ id: 1 }],
    trustStats: { sellers: 4 },
    servicesTile: { coverUrl: "x" },
    highlights: [],
    serviceCount: 3
};

describe("homeBootstrap", () => {
    beforeEach(() => {
        mockGet.mockReset();
        _resetHomeBootstrap();
    });

    it("makes ONE request for all sections", async () => {
        mockGet.mockResolvedValue({ data: { data: bundle } });
        const fallback = vi.fn();
        const results = await Promise.all([
            getHomeSection("departments", fallback),
            getHomeSection("trustStats", fallback),
            getHomeSection("servicesTile", fallback),
            getHomeSection("serviceCount", fallback)
        ]);
        expect(mockGet).toHaveBeenCalledTimes(1);
        expect(mockGet).toHaveBeenCalledWith("/categories/home");
        expect(results).toEqual([[{ id: 1 }], { sellers: 4 }, { coverUrl: "x" }, 3]);
        expect(fallback).not.toHaveBeenCalled();
    });

    it("treats an empty array and zero as real values, not as missing", async () => {
        mockGet.mockResolvedValue({ data: { data: { ...bundle, serviceCount: 0 } } });
        const fallback = vi.fn();
        expect(await getHomeSection("highlights", fallback)).toEqual([]);
        expect(await getHomeSection("serviceCount", fallback)).toBe(0);
        expect(fallback).not.toHaveBeenCalled();
    });

    it("falls back to the original endpoint for a section the server left null", async () => {
        mockGet.mockResolvedValue({ data: { data: { ...bundle, trustStats: null } } });
        const fallback = vi.fn().mockResolvedValue({ sellers: 9 });
        expect(await getHomeSection("trustStats", fallback)).toEqual({ sellers: 9 });
        expect(fallback).toHaveBeenCalledTimes(1);
    });

    it("falls back for every section when the bundle request fails, and retries it next time", async () => {
        mockGet.mockRejectedValueOnce(new Error("404")).mockResolvedValueOnce({ data: { data: bundle } });
        const fallback = vi.fn().mockResolvedValue("old");
        expect(await getHomeSection("departments", fallback)).toBe("old");
        await new Promise((r) => setTimeout(r, 0));
        expect(await getHomeSection("departments", fallback)).toEqual([{ id: 1 }]);
        expect(mockGet).toHaveBeenCalledTimes(2);
    });

    it("reuses the bundle for repeat visits within 30 seconds", async () => {
        mockGet.mockResolvedValue({ data: { data: bundle } });
        await loadHomeBootstrap();
        await loadHomeBootstrap();
        expect(mockGet).toHaveBeenCalledTimes(1);
    });
});
