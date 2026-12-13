// Decides what a swipe-feed slide shows for a product (Phase 5B).
//
// A slide is a carousel of ALL the product's media: every video and every
// photo, in order (videos first, then photos by display order: the schema has
// no shared order across the two tables). Items come from the best source
// available, in this order:
//   1. product.media     - compact list from GET /products?include_media=1
//                          [{ type: "image"|"video", url, poster }]
//   2. product.videos / product.images - the detail endpoint's arrays
//   3. `fetched`         - { videos: [url], images: [url] } looked up lazily by
//                          the feed when the list response carried no media
//   4. product.first_video_url + product.image_url - what the old list returned
// The first source that yields items wins; nothing is merged across sources.

export const FEED_MEDIA_CAP = 10;

// Broken/empty/odd values are dropped here instead of crashing a slide.
const usable = (url) => typeof url === "string" && /^(https?:\/\/|\/|blob:|data:image\/)/i.test(url.trim());

const video = (src, poster) => ({ type: "video", src, poster: usable(poster) ? poster : null });
const image = (src) => ({ type: "image", src, poster: null });

function fromSources(product, fetched) {
    const cover = usable(product?.image_url) ? product.image_url : null;

    if (Array.isArray(product?.media) && product.media.length) {
        return product.media.map((m) =>
            m?.type === "video" ? video(m.url, m.poster || cover) : m?.type === "image" ? image(m.url) : null
        );
    }

    if (Array.isArray(product?.videos) || Array.isArray(product?.images)) {
        const videos = (product.videos || []).map((v) => video(v?.video_url, cover));
        const images = (product.images || []).map((i) => image(i?.image_url));
        if (videos.length || images.length) return [...videos, ...images];
    }

    if (fetched && (fetched.videos?.length || fetched.images?.length)) {
        return [...(fetched.videos || []).map((u) => video(u, cover)), ...(fetched.images || []).map(image)];
    }

    return [
        ...(product?.first_video_url ? [video(product.first_video_url, cover)] : []),
        ...(cover ? [image(cover)] : [])
    ];
}

// All showable items for a product. `brokenSrcs` (a Set of URLs that failed to
// load) are skipped; `imagesOnly` (Data Saver) drops videos when photos exist.
export function getFeedItems(product, fetched, { brokenSrcs, imagesOnly = false } = {}) {
    const seen = new Set();
    let items = fromSources(product, fetched).filter((item) => {
        if (!item || !usable(item.src) || seen.has(item.src) || brokenSrcs?.has(item.src)) return false;
        seen.add(item.src);
        return true;
    });
    if (imagesOnly && items.some((i) => i.type === "image")) items = items.filter((i) => i.type === "image");
    return items.slice(0, FEED_MEDIA_CAP);
}

// `index` is clamped to a valid position; the caller owns stepping.
export function pickFeedMedia(product, fetched, index = 0, options = {}) {
    const items = getFeedItems(product, fetched, options);
    if (!items.length) return { type: "none", items: [], index: 0, count: 0 };

    const safe = Math.min(Math.max(Number.isFinite(index) ? Math.trunc(index) : 0, 0), items.length - 1);
    const current = items[safe];
    return {
        type: current.type,
        src: current.src,
        poster: current.type === "video" ? current.poster || (usable(product?.image_url) ? product.image_url : null) : null,
        items,
        index: safe,
        count: items.length
    };
}
