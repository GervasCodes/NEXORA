// Phase 5B: GET /products?include_media=1 adds a compact media list per product with ONE extra query.
jest.mock("../../../src/config/db", () => ({ query: jest.fn() }));
jest.mock("../../../src/config/dbRead", () => ({ query: jest.fn() }));

const dbRead = require("../../../src/config/dbRead");
const repo = require("../../../src/modules/product/product.repository");

const baseArgs = { page: 1, limit: 12, sort: undefined };

const stubQueries = (productRows, mediaRows) => {
    dbRead.query.mockReset();
    dbRead.query
        .mockResolvedValueOnce([productRows])          // product list
        .mockResolvedValueOnce([[{ total: productRows.length }]]); // count
    if (mediaRows) dbRead.query.mockResolvedValueOnce([mediaRows]); // media (only when asked)
};

describe("product.repository.findAll include_media", () => {
    it("does not touch the media tables unless asked (other pages unaffected)", async () => {
        stubQueries([{ id: 1, image_url: "c.jpg" }]);
        const { rows } = await repo.findAll({ ...baseArgs });
        expect(dbRead.query).toHaveBeenCalledTimes(2);
        expect(rows[0].media).toBeUndefined();
    });

    it("loads media for the whole page in one extra query: videos first, then photos in order", async () => {
        stubQueries(
            [{ id: 1, image_url: "cover.jpg" }, { id: 2, image_url: null }],
            [
                { product_id: 1, type: "video", url: "v1.mp4" },
                { product_id: 1, type: "image", url: "a.jpg" },
                { product_id: 1, type: "image", url: "b.jpg" },
                { product_id: 2, type: "image", url: "c.jpg" }
            ]
        );
        const { rows } = await repo.findAll({ ...baseArgs, includeMedia: true });

        expect(dbRead.query).toHaveBeenCalledTimes(3); // list + count + ONE media query (not N+1)
        const [sql, params] = dbRead.query.mock.calls[2];
        expect(sql).toMatch(/product_videos[\s\S]*UNION ALL[\s\S]*product_images/);
        expect(params).toEqual([[1, 2], [1, 2]]);

        expect(rows[0].media).toEqual([
            { type: "video", url: "v1.mp4", poster: "cover.jpg" },
            { type: "image", url: "a.jpg", poster: null },
            { type: "image", url: "b.jpg", poster: null }
        ]);
        expect(rows[0].media_count).toBe(3);
        expect(rows[1].media).toEqual([{ type: "image", url: "c.jpg", poster: null }]);
        // existing fields are kept
        expect(rows[0].image_url).toBe("cover.jpg");
    });

    it("caps the list at FEED_MEDIA_CAP but reports the real count; products without media get an empty list", async () => {
        const many = Array.from({ length: 14 }, (_, i) => ({ product_id: 1, type: "image", url: `p${i}.jpg` }));
        stubQueries([{ id: 1 }, { id: 3 }], many);
        const { rows } = await repo.findAll({ ...baseArgs, includeMedia: true });
        expect(rows[0].media).toHaveLength(repo.FEED_MEDIA_CAP);
        expect(rows[0].media_count).toBe(14);
        expect(rows[1].media).toEqual([]);
        expect(rows[1].media_count).toBe(0);
    });

    it("skips rows with an empty url and makes no media query for an empty page", async () => {
        stubQueries([{ id: 1 }], [{ product_id: 1, type: "image", url: "" }, { product_id: 1, type: "image", url: "ok.jpg" }]);
        const { rows } = await repo.findAll({ ...baseArgs, includeMedia: true });
        expect(rows[0].media.map((m) => m.url)).toEqual(["ok.jpg"]);

        stubQueries([]);
        await repo.findAll({ ...baseArgs, includeMedia: true });
        expect(dbRead.query).toHaveBeenCalledTimes(2);
    });
});
