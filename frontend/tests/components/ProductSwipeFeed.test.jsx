import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, waitFor, act, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const mockGet = vi.fn();
vi.mock("../../src/api/client", () => ({
    default: { get: (...args) => mockGet(...args) }
}));
vi.mock("../../src/context/LanguageContext", () => ({ useLanguage: () => ({ t: (key) => key }) }));
vi.mock("../../src/context/CurrencyContext", () => ({ useCurrency: () => ({ format: (v) => `TZS ${v}` }) }));
vi.mock("../../src/context/AuthContext", () => ({ useAuth: () => ({ user: null }) }));

import ProductSwipeFeed, { LOAD_AHEAD } from "../../src/components/ProductSwipeFeed";

// setupTests' IntersectionObserver stub never fires. Swap in one that
// records its targets so a test can report "slide N is now on screen".
let observers = [];
class RecordingObserver {
    constructor(callback) { this.callback = callback; this.targets = []; observers.push(this); }
    observe(node) { this.targets.push(node); }
    unobserve() {}
    disconnect() {}
}
const realObserver = global.IntersectionObserver;
const realPlay = window.HTMLMediaElement.prototype.play;

const showSlide = (index) => {
    const observer = observers[observers.length - 1];
    const target = observer.targets.find((node) => node.dataset.feedIndex === String(index));
    act(() => observer.callback([{ isIntersecting: true, target }]));
};

const makeProducts = (count, overrides = {}) =>
    Array.from({ length: count }, (_, i) => ({
        id: i + 1,
        slug: `product-${i + 1}`,
        name: `Product ${i + 1}`,
        price: "1000",
        discount_price: null,
        store_name: "Store",
        image_url: `https://img.test/${i + 1}.jpg`,
        ...(overrides[i] || {})
    }));

const baseProps = { hasMore: false, loadingMore: false, onLoadMore: vi.fn(), onClose: vi.fn(), onOpenFilters: vi.fn() };

const renderFeed = (props) =>
    render(
        <MemoryRouter>
            <ProductSwipeFeed {...baseProps} {...props} />
        </MemoryRouter>
    );

beforeEach(() => {
    observers = [];
    global.IntersectionObserver = RecordingObserver;
    window.HTMLMediaElement.prototype.play = vi.fn();
    mockGet.mockReset();
    mockGet.mockResolvedValue({ data: { data: { videos: [] } } });
    baseProps.onLoadMore = vi.fn();
});

afterEach(() => {
    global.IntersectionObserver = realObserver;
    window.HTMLMediaElement.prototype.play = realPlay;
});

describe("ProductSwipeFeed media", () => {
    it("plays a product's video when it has one, and shows its image otherwise", () => {
        const products = makeProducts(2, { 1: { videos: [{ id: 9, video_url: "https://cdn.test/clip.mp4" }] } });
        renderFeed({ products });

        // Slide 0 has no video: image only.
        expect(document.body.querySelector("video")).toBeNull();
        expect(document.body.querySelector("img")).toHaveAttribute("src", "https://img.test/1.jpg");

        // Slide 1 has one: it becomes the active slide and plays.
        showSlide(1);
        expect(document.body.querySelector("video")).toHaveAttribute("src", "https://cdn.test/clip.mp4");
    });

    it("finds a video the list response didn't include by looking up the product detail", async () => {
        mockGet.mockResolvedValue({ data: { data: { videos: [{ id: 1, video_url: "https://cdn.test/detail.mp4" }] } } });
        renderFeed({ products: makeProducts(1) });

        await waitFor(() => expect(document.body.querySelector("video")).toHaveAttribute("src", "https://cdn.test/detail.mp4"));
        // Phase 6.1 follow-up: this lookup now has its own request timeout.
        expect(mockGet).toHaveBeenCalledWith("/products/product-1", { timeout: 8000 });
    });
});

describe("ProductSwipeFeed carousel (Phase 5B)", () => {
    const mediaProduct = {
        media: [
            { type: "video", url: "https://cdn.test/clip.mp4", poster: null },
            { type: "image", url: "https://img.test/a.jpg" },
            { type: "image", url: "https://img.test/b.jpg" }
        ],
        media_count: 3
    };
    const dots = () => document.body.querySelectorAll("div.absolute.top-3 > span");
    const mainImage = () => document.body.querySelector('img[alt="Product 1"]');

    it("steps through the video AND every photo, with one dot each, and uses no detail request", () => {
        renderFeed({ products: makeProducts(1, { 0: mediaProduct }) });
        expect(mockGet).not.toHaveBeenCalled();
        expect(dots()).toHaveLength(3);
        expect(document.body.querySelector("video")).toHaveAttribute("src", "https://cdn.test/clip.mp4");

        const next = screen.getByRole("button", { name: "products.feedNextMedia" });
        fireEvent.click(next);
        expect(document.body.querySelector("video")).toBeNull();
        expect(mainImage()).toHaveAttribute("src", "https://img.test/a.jpg");
        fireEvent.click(next);
        expect(mainImage()).toHaveAttribute("src", "https://img.test/b.jpg");
        expect(next).toBeDisabled();

        fireEvent.click(screen.getByRole("button", { name: "products.feedPrevMedia" }));
        expect(mainImage()).toHaveAttribute("src", "https://img.test/a.jpg");
    });

    it("swipes horizontally between items but ignores mostly-vertical gestures", () => {
        renderFeed({ products: makeProducts(1, { 0: mediaProduct }) });
        const section = document.body.querySelector("section[data-feed-index=\"0\"]");
        const swipe = (from, to) => {
            fireEvent.touchStart(section, { touches: [{ clientX: from[0], clientY: from[1] }] });
            fireEvent.touchEnd(section, { changedTouches: [{ clientX: to[0], clientY: to[1] }] });
        };
        swipe([200, 300], [100, 310]); // left swipe -> next
        expect(mainImage()).toHaveAttribute("src", "https://img.test/a.jpg");
        swipe([200, 300], [190, 120]); // vertical scroll -> unchanged
        expect(mainImage()).toHaveAttribute("src", "https://img.test/a.jpg");
        swipe([100, 300], [220, 300]); // right swipe -> previous
        expect(document.body.querySelector("video")).not.toBeNull();
    });

    it("skips a photo that fails to load instead of leaving the slide blank", () => {
        const products = makeProducts(1, { 0: { media: [{ type: "image", url: "https://img.test/bad.jpg" }, { type: "image", url: "https://img.test/good.jpg" }] } });
        renderFeed({ products });
        fireEvent.error(mainImage());
        expect(mainImage()).toHaveAttribute("src", "https://img.test/good.jpg");
        expect(screen.queryByRole("button", { name: "products.feedNextMedia" })).toBeNull();
    });
});

describe("ProductSwipeFeed media lookup fallback (Phase 5B)", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());
    const flush = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    const detail = { data: { data: { videos: [], images: [{ image_url: "https://img.test/1.jpg", display_order: 0 }, { image_url: "https://img.test/2.jpg", display_order: 1 }] } } };

    it("a failed lookup is retried with backoff (not cached as 'no media') and a loading state shows meanwhile", async () => {
        mockGet.mockReset();
        mockGet.mockRejectedValueOnce(new Error("timeout")).mockResolvedValue(detail);
        renderFeed({ products: makeProducts(1) });

        await flush();
        expect(mockGet).toHaveBeenCalledTimes(1);
        expect(screen.getByRole("status")).toHaveTextContent("products.feedLoadingMedia");

        await flush(500);
        expect(mockGet).toHaveBeenCalledTimes(1); // still backing off
        await flush(600);
        expect(mockGet).toHaveBeenCalledTimes(2);
        expect(screen.getByRole("button", { name: "products.feedNextMedia" })).toBeInTheDocument();
        expect(screen.queryByRole("status")).toBeNull();
    });

    it("gives up after the retries, then offers a Retry button that tries again", async () => {
        mockGet.mockReset();
        mockGet.mockRejectedValue(new Error("down"));
        renderFeed({ products: makeProducts(1) });

        await flush();
        await flush(1000);
        await flush(3000);
        await flush(8000);
        expect(mockGet).toHaveBeenCalledTimes(4); // 1 try + 3 retries
        const retry = screen.getByRole("button", { name: /products.feedMediaRetry/ });

        mockGet.mockResolvedValue(detail);
        fireEvent.click(retry);
        await flush();
        expect(mockGet).toHaveBeenCalledTimes(5);
        expect(screen.getByRole("button", { name: "products.feedNextMedia" })).toBeInTheDocument();
    });
});

describe("ProductSwipeFeed pagination", () => {
    it("requests the next page once when the shopper nears the end, not on every slide change", () => {
        const onLoadMore = vi.fn();
        renderFeed({ products: makeProducts(8), hasMore: true, onLoadMore });

        showSlide(8 - LOAD_AHEAD - 1);
        expect(onLoadMore).not.toHaveBeenCalled();

        showSlide(8 - LOAD_AHEAD);
        expect(onLoadMore).toHaveBeenCalledTimes(1);

        // Same loaded length, still near the end: no second request.
        showSlide(8 - 1);
        showSlide(8 - LOAD_AHEAD);
        expect(onLoadMore).toHaveBeenCalledTimes(1);
    });

    it("asks again after more products have loaded, and never when there is nothing more", () => {
        const onLoadMore = vi.fn();
        const { rerender } = renderFeed({ products: makeProducts(8), hasMore: true, onLoadMore });
        showSlide(7);
        expect(onLoadMore).toHaveBeenCalledTimes(1);

        rerender(
            <MemoryRouter>
                <ProductSwipeFeed {...baseProps} products={makeProducts(16)} hasMore onLoadMore={onLoadMore} />
            </MemoryRouter>
        );
        showSlide(15);
        expect(onLoadMore).toHaveBeenCalledTimes(2);

        const noMore = vi.fn();
        renderFeed({ products: makeProducts(4), hasMore: false, onLoadMore: noMore });
        showSlide(3);
        expect(noMore).not.toHaveBeenCalled();
    });
});
