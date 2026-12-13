import { describe, it, expect } from "vitest";
import { pickFeedMedia, getFeedItems, FEED_MEDIA_CAP } from "../../src/utils/feedMedia";

const cover = "https://img.test/cover.jpg";

describe("getFeedItems / pickFeedMedia (Phase 5B)", () => {
    it("video plus images: keeps ALL of them, video first, photos after", () => {
        const product = {
            image_url: cover,
            media: [
                { type: "video", url: "https://cdn.test/a.mp4", poster: null },
                { type: "image", url: "https://img.test/1.jpg" },
                { type: "image", url: "https://img.test/2.jpg" }
            ]
        };
        const items = getFeedItems(product);
        expect(items.map((i) => i.type)).toEqual(["video", "image", "image"]);
        const first = pickFeedMedia(product, null, 0);
        expect(first).toMatchObject({ type: "video", src: "https://cdn.test/a.mp4", poster: cover, count: 3, index: 0 });
        expect(pickFeedMedia(product, null, 2)).toMatchObject({ type: "image", src: "https://img.test/2.jpg", index: 2 });
    });

    it("only images", () => {
        const product = { image_url: cover, images: [{ image_url: "https://img.test/1.jpg" }, { image_url: "https://img.test/2.jpg" }] };
        expect(getFeedItems(product).map((i) => i.src)).toEqual(["https://img.test/1.jpg", "https://img.test/2.jpg"]);
    });

    it("only videos", () => {
        const product = { image_url: cover, videos: [{ video_url: "https://cdn.test/a.mp4" }] };
        expect(pickFeedMedia(product, null, 0)).toMatchObject({ type: "video", count: 1, poster: cover });
    });

    it("many videos: every video is reachable, not just the first", () => {
        const product = { image_url: cover, videos: [{ video_url: "https://cdn.test/a.mp4" }, { video_url: "https://cdn.test/b.mp4" }, { video_url: "https://cdn.test/c.mp4" }] };
        expect(getFeedItems(product).map((i) => i.src)).toEqual(["https://cdn.test/a.mp4", "https://cdn.test/b.mp4", "https://cdn.test/c.mp4"]);
    });

    it("uses lazily fetched media when the list had none, and the old list fields as the last resort", () => {
        const fetched = { videos: ["https://cdn.test/v.mp4"], images: ["https://img.test/1.jpg", "https://img.test/2.jpg"] };
        expect(getFeedItems({ image_url: cover }, fetched).map((i) => i.type)).toEqual(["video", "image", "image"]);
        expect(getFeedItems({ image_url: cover, first_video_url: "https://cdn.test/v.mp4" }).map((i) => i.type)).toEqual(["video", "image"]);
        expect(getFeedItems({ image_url: cover }).map((i) => i.src)).toEqual([cover]);
    });

    it("skips broken, empty, odd and duplicate URLs without crashing", () => {
        const product = {
            image_url: cover,
            media: [
                { type: "image", url: "" },
                { type: "image", url: null },
                { type: "image", url: "javascript:alert(1)" },
                { type: "audio", url: "https://x.test/a.mp3" },
                null,
                { type: "image", url: "https://img.test/bad.jpg" },
                { type: "image", url: "https://img.test/ok.jpg" },
                { type: "image", url: "https://img.test/ok.jpg" }
            ]
        };
        const items = getFeedItems(product, null, { brokenSrcs: new Set(["https://img.test/bad.jpg"]) });
        expect(items.map((i) => i.src)).toEqual(["https://img.test/ok.jpg"]);
    });

    it("clamps the index and returns an empty result when nothing is usable", () => {
        const product = { media: [{ type: "image", url: "https://img.test/1.jpg" }, { type: "image", url: "https://img.test/2.jpg" }] };
        expect(pickFeedMedia(product, null, -5).index).toBe(0);
        expect(pickFeedMedia(product, null, 99).index).toBe(1);
        expect(pickFeedMedia(product, null, NaN).index).toBe(0);
        expect(pickFeedMedia({}, undefined)).toEqual({ type: "none", items: [], index: 0, count: 0 });
        expect(pickFeedMedia({ media: [{ type: "image", url: "" }] }, null, 3)).toMatchObject({ type: "none", count: 0 });
    });

    it("caps the carousel", () => {
        const media = Array.from({ length: 25 }, (_, i) => ({ type: "image", url: `https://img.test/${i}.jpg` }));
        expect(getFeedItems({ media })).toHaveLength(FEED_MEDIA_CAP);
    });

    it("Data Saver: images only when photos exist, otherwise the video stays", () => {
        const mixed = { media: [{ type: "video", url: "https://cdn.test/a.mp4" }, { type: "image", url: "https://img.test/1.jpg" }] };
        expect(getFeedItems(mixed, null, { imagesOnly: true }).map((i) => i.type)).toEqual(["image"]);
        const videoOnly = { media: [{ type: "video", url: "https://cdn.test/a.mp4" }] };
        expect(getFeedItems(videoOnly, null, { imagesOnly: true }).map((i) => i.type)).toEqual(["video"]);
    });
});
