const categoryRepository = require("./category.repository");
const { uploadToCloudinary } = require("../../utils/cloudinaryUpload");
const socket = require("../../socket/socket");
const cache = require("../../utils/cache");
const mapLimit = require("../../utils/mapLimit");

// namespace for every cached category/department read below.
// Bumped (not deleted key-by-key) on any write that changes what one of
// these reads would return - see the CACHE_NAMESPACE.bumpVersion calls
// throughout this file, and utils/cache.js for why versioning is used
// instead of exact-key deletion.
const CACHE_NAMESPACE = "categories";

const toSlug = (name) =>
    name.toLowerCase().trim().replace(/\s+/g, "-").replace(/[^\w-]/g, "");

// How many trending products to preview on a department card.
const TRENDING_PREVIEW_LIMIT = 3;
// How many recent products to return per department (data layer for
// "recently added products" feed).
const RECENT_PREVIEW_LIMIT = 6;
// Window for the "N new this week" card indicator.
const NEW_WINDOW_DAYS = 7;
// Row length for the department page's promotions/sponsored sections.
const SECTION_LIMIT = 6;
// How many stores to feature on a department page.
const FEATURED_STORES_LIMIT = 4;

exports.listPublic = async () => {
    return cache.getOrSet(CACHE_NAMESPACE, "listPublic", () => categoryRepository.findAllActive());
};

exports.listForAdmin = async () => {
    return categoryRepository.findAllForAdmin();
};

// The homepage's hardcoded "Services" tile (Home.jsx's DepartmentDiscovery)
// needs a cover image without pulling in the rest of a department object
// (product counts/trending/etc. don't apply to it) and without the
// 'services' row's other admin-facing fields, which stay deliberately
// unused (see findAllForAdmin's comment) - id is included so
// AdminServiceCategories.jsx can POST straight to the existing
// /categories/:id/cover upload endpoint, no new upload route needed.
// Round-3 phase 2.
exports.getServicesTile = async () => {
    return cache.getOrSet(CACHE_NAMESPACE, "servicesTile", async () => {
        const category = await categoryRepository.findBySlug("services");
        if (!category) return null;
        return { id: category.id, coverUrl: category.cover_image_url };
    });
};

// Home.jsx's hero trust strip: live counts of verified sellers and active
// products platform-wide. 30s TTL (shorter than this file's other
// cache.getOrSet calls, which default to ~45s) since these are the two
// numbers on the page most literally promising "live" to the shopper.
exports.getTrustStats = async () => {
    return cache.getOrSet(CACHE_NAMESPACE, "trustStats", () => categoryRepository.countTrustStats(), 30);
};

// Phase 0: everything the home page's top sections need in ONE request
// (departments, trust strip, Services tile cover and count, hero carousel
// slides). The page used to make five separate calls on load, each taking a
// database connection. Each section falls back to null on its own failure, so
// the page can re-request just that section, and an incomplete bundle is not
// cached.
exports.getHomeBootstrap = async () => {
    const serviceCategoryService = require("../serviceCategory/serviceCategory.service");
    const safe = (promise) => promise.catch(() => null);

    return cache.getOrSet(CACHE_NAMESPACE, "homeBootstrap", async () => {
        const departments = await safe(exports.listDepartments());
        const [trustStats, servicesTile, highlights, serviceCategories] = await Promise.all([
            safe(exports.getTrustStats()),
            safe(exports.getServicesTile()),
            safe(exports.getHomeHighlights()),
            safe(serviceCategoryService.listWithCounts())
        ]);

        return {
            departments,
            trustStats,
            servicesTile,
            highlights,
            serviceCount: Array.isArray(serviceCategories)
                ? serviceCategories.reduce((sum, c) => sum + (c.serviceCount || 0), 0)
                : null
        };
    }, 30, (bundle) => Object.values(bundle).every((value) => value !== null));
};

// Homepage department cards: each active category plus its live product
// count, a trending-products preview, recent products, and a "new this
// week" count. N+1 by design - there are only a handful of departments,
// so a few extra queries per card is simpler and clearer than one large
// aggregate query. Order is the admin-set display_order, then name
// (findAllActive) - departments can no longer be bought into the front.
exports.listDepartments = async () => {
    return cache.getOrSet(CACHE_NAMESPACE, "listDepartments", async () => {
        const categories = await categoryRepository.findAllActive();

        // Phase 0: at most 2 departments (8 queries) at a time. Unbounded this was
        // departments x 4 queries at once, enough to fill the connection pool.
        return mapLimit(
            categories,
            2,
            async (category) => {
                const [productCount, trending, recent, newCount] = await Promise.all([
                    categoryRepository.countProductsByCategory(category.id),
                    categoryRepository.findTrendingByCategory(category.id, TRENDING_PREVIEW_LIMIT),
                    categoryRepository.findRecentByCategory(category.id, RECENT_PREVIEW_LIMIT),
                    categoryRepository.countRecentByCategory(category.id, NEW_WINDOW_DAYS)
                ]);

                return { ...category, productCount, trending, recent, newCount };
            }
        );
    });
};

// Single-department lookup for the department page - covers, count,
// trending/recent (same as the homepage card) plus the Phase 2C sections
// (promotions, sponsored, featured stores) that only make sense once
// you're already looking at one department, not fanned out across all 7.
// Maintenance status is live/authoritative-sensitive (shoppers need to see
// a maintenance window end/change promptly, and the socket broadcast in
// notifyMaintenanceChange already handles same-tab freshness) - so the
// maintenance-check itself always runs straight against the DB, and only
// the resulting department payload (once we know it's neither missing nor
// in maintenance) goes through the cache below. A department flipping
// into maintenance is caught by the cache-namespace bump in
// setCategoryActive/scheduleMaintenance/applyDueMaintenanceSchedules
// anyway, but this ordering means even an unbumped cache read can never
// serve stale content for a department that's currently down.
exports.getDepartmentBySlug = async (slug) => {
    const category = await categoryRepository.findBySlug(slug);
    if (!category) {
        return null;
    }

    // A truly deactivated department must disappear completely - same as
    // if the row didn't exist at all. No maintenance page, not even
    // reachable by direct link.
    if (category.status === "deactivated") {
        return null;
    }

    // A department in maintenance is a different case from "doesn't
    // exist": the frontend shows a maintenance page instead of a 404 for
    // this one, and the page is still reachable by direct link. See
    // category.controller.js#getDepartment.
    if (category.status === "maintenance") {
        const error = new Error(
            category.maintenance_message || `${category.name} is temporarily unavailable for maintenance.`
        );
        error.isMaintenance = true;
        error.departmentName = category.name;
        error.estimatedReturn = category.maintenance_scheduled_end || null;
        throw error;
    }

    return cache.getOrSet(CACHE_NAMESPACE, { fn: "getDepartmentBySlug", slug }, async () => {
        const [productCount, trending, recent, newCount, promotions, sponsored, featuredStores] = await Promise.all([
            categoryRepository.countProductsByCategory(category.id),
            categoryRepository.findTrendingByCategory(category.id, TRENDING_PREVIEW_LIMIT),
            categoryRepository.findRecentByCategory(category.id, RECENT_PREVIEW_LIMIT),
            categoryRepository.countRecentByCategory(category.id, NEW_WINDOW_DAYS),
            categoryRepository.findPromotionsByCategory(category.id, SECTION_LIMIT),
            categoryRepository.findSponsoredByCategory(category.id, SECTION_LIMIT),
            categoryRepository.findFeaturedStoresByCategory(category.id, FEATURED_STORES_LIMIT)
        ]);

        return { ...category, productCount, trending, recent, newCount, promotions, sponsored, featuredStores };
    });
};

// Limits for each homepage hero-carousel source - kept small since
// these are hero slides, not a listing row (unlike SECTION_LIMIT /
// FEATURED_STORES_LIMIT above, which back full department-page rows).
const HOME_VIDEO_LIMIT = 4;
const HOME_SPONSORED_LIMIT = 4;
const HOME_PROMOTION_LIMIT = 4;
const HOME_FEATURED_STORE_LIMIT = 3;
// Hard cap on the assembled deck regardless of how much each source has
// available - a hero carousel longer than this stops being skimmable.
const HOME_CAROUSEL_MAX_SLIDES = 8;

// Homepage hero carousel (Phase 11 - Home Redesign): the image/video
// scroll Home.jsx was missing. Reuses the exact same paid-placement +
// promotions sources getDepartmentBySlug already renders per department
// (see findGlobalPromotions/findGlobalSponsored/findGlobalFeaturedStores
// in category.repository.js), generalized platform-wide, plus seller
// promo videos (Phase 7) which have no per-department home at all.
// Promo videos lead the deck - a moving thumbnail earns more attention
// in a hero slot than a still image - then sponsored products, on-sale
// products, and featured stores fill the rest up to the cap. Cached
// under the same namespace/TTL as every other public category read
// (see cache.js) - a ~45s staleness window on hero promo content is the
// same tolerance the per-department sections already accept, not a new
// consistency decision.
exports.getHomeHighlights = async () => {
    return cache.getOrSet(CACHE_NAMESPACE, "homeHighlights", async () => {
        const [videos, sponsored, promotions, featuredStores] = await Promise.all([
            categoryRepository.findActivePromoVideos(HOME_VIDEO_LIMIT),
            categoryRepository.findGlobalSponsored(HOME_SPONSORED_LIMIT),
            categoryRepository.findGlobalPromotions(HOME_PROMOTION_LIMIT),
            categoryRepository.findGlobalFeaturedStores(HOME_FEATURED_STORE_LIMIT)
        ]);

        const slides = [
            ...videos.map((v) => ({
                type: "promo_video",
                title: v.store_name,
                subtitle: "Watch the store",
                imageUrl: null,
                videoUrl: v.promo_video_url,
                href: `/stores/${v.store_slug}`,
                badge: null,
                price: null,
                discountPrice: null
            })),
            ...sponsored.map((p) => ({
                type: "sponsored_product",
                title: p.name,
                subtitle: p.store_name,
                imageUrl: p.image_url,
                videoUrl: null,
                href: `/products/${p.slug}`,
                badge: "Sponsored",
                price: p.price,
                discountPrice: p.discount_price
            })),
            ...promotions.map((p) => ({
                type: "promotion_product",
                title: p.name,
                subtitle: p.store_name,
                imageUrl: p.image_url,
                videoUrl: null,
                href: `/products/${p.slug}`,
                badge: "On sale",
                price: p.price,
                discountPrice: p.discount_price
            })),
            ...featuredStores.map((s) => ({
                type: "featured_store",
                title: s.store_name,
                subtitle: s.show_verified_badge ? "Verified store" : "Featured store",
                imageUrl: s.store_banner || s.store_logo,
                videoUrl: null,
                href: `/stores/${s.store_slug}`,
                badge: "Featured store",
                price: null,
                discountPrice: null
            }))
            // A store/product missing both its banner-or-logo and any
            // video has nothing to show on a slide - drop it rather
            // than rendering a blank one.
        ].filter((slide) => slide.videoUrl || slide.imageUrl);

        return slides.slice(0, HOME_CAROUSEL_MAX_SLIDES);
    });
};

exports.createCategory = async (name, description, displayOrder) => {
    const slug = toSlug(name);

    const existing = await categoryRepository.findBySlug(slug);
    if (existing) {
        throw new Error("A category with this name already exists");
    }

    const categoryId = await categoryRepository.create(name, slug, description, displayOrder);
    await cache.bumpVersion(CACHE_NAMESPACE);
    return { categoryId, slug };
};

exports.updateCategory = async (id, name, description, displayOrder) => {
    const category = await categoryRepository.findById(id);
    if (!category) {
        throw new Error("Category not found");
    }

    const slug = toSlug(name);
    const existing = await categoryRepository.findBySlug(slug);

    if (existing && existing.id !== Number(id)) {
        throw new Error("A category with this name already exists");
    }

    const nextDisplayOrder = displayOrder === undefined ? category.display_order : displayOrder;
    await categoryRepository.update(id, name, slug, description, nextDisplayOrder);
    await cache.bumpVersion(CACHE_NAMESPACE);
};

exports.uploadCoverImage = async (id, file) => {
    const category = await categoryRepository.findById(id);
    if (!category) {
        throw new Error("Category not found");
    }

    const result = await uploadToCloudinary(file.buffer, "categories/covers");
    await categoryRepository.updateCoverImage(id, result.secure_url);
    await cache.bumpVersion(CACHE_NAMESPACE);
    return result.secure_url;
};

// Toast/in-app alert broadcast for the department the shopper-facing app
// listens for (frontend/src/components/DepartmentMaintenanceListener.jsx
// and DepartmentPage.jsx). Fires on every transition regardless of
// whether it was a manual admin click or an automated schedule tick
// (jobs/departmentMaintenanceSchedule.job.js), so shoppers get the same
// live notice either way.
const notifyMaintenanceChange = (category, status, message) => {
    socket.emitToAll("department:maintenance", {
        categoryId: category.id,
        slug: category.slug,
        name: category.name,
        status, // "entered" | "exited"
        message: message || null
    });
};

exports.setCategoryActive = async (id, isActive, maintenanceMessage) => {
    const category = await categoryRepository.findById(id);
    if (!category) {
        throw new Error("Category not found");
    }

    await categoryRepository.setActive(id, isActive, maintenanceMessage);
    await cache.bumpVersion(CACHE_NAMESPACE);
    notifyMaintenanceChange(category, isActive ? "exited" : "entered", isActive ? null : maintenanceMessage);
};

// True deactivation - distinct from setCategoryActive(id, false, ...)
// above, which only puts a department into maintenance. A deactivated
// department is hidden completely (see getDepartmentBySlug), so shoppers
// currently on its page need to be routed away rather than shown a
// maintenance screen - reuse the same "department:maintenance" socket
// event shoppers already listen for with a distinct status so
// DepartmentPage.jsx can tell the two apart.
exports.deactivateDepartment = async (id) => {
    const category = await categoryRepository.findById(id);
    if (!category) {
        throw new Error("Category not found");
    }

    await categoryRepository.setDeactivated(id);
    await cache.bumpVersion(CACHE_NAMESPACE);

    socket.emitToAll("department:maintenance", {
        categoryId: category.id,
        slug: category.slug,
        name: category.name,
        status: "deactivated",
        message: null
    });
};

// Schedules (or immediately applies, if startAt has already arrived) a
// maintenance window for a department. See
// category.repository.js#scheduleMaintenance for the "starts now" rule.
exports.scheduleMaintenance = async (id, startAt, endAt, message) => {
    const category = await categoryRepository.findById(id);
    if (!category) {
        throw new Error("Category not found");
    }
    if (startAt && endAt && new Date(endAt) <= new Date(startAt)) {
        throw new Error("End time must be after start time");
    }

    const startedNow = await categoryRepository.scheduleMaintenance(id, startAt, endAt, message);
    // Bump regardless of startedNow: even a future-dated window changes
    // category.maintenance_scheduled_start/end, which admin views read -
    // and the RF5 scope only caches public reads (listPublic/
    // listDepartments/getDepartmentBySlug), none of which expose a
    // *scheduled* window differently until it actually takes effect, so
    // this is a low-cost, correctness-first bump rather than a
    // meaningfully wasteful one.
    await cache.bumpVersion(CACHE_NAMESPACE);
    if (startedNow) {
        notifyMaintenanceChange(category, "entered", message);
    }
    return { startedNow };
};

exports.cancelScheduledMaintenance = async (id) => {
    const category = await categoryRepository.findById(id);
    if (!category) {
        throw new Error("Category not found");
    }

    await categoryRepository.cancelScheduledMaintenance(id);
    await cache.bumpVersion(CACHE_NAMESPACE);
};

// Called by the cron job - applies every due transition and broadcasts
// each one exactly like a manual toggle would.
exports.applyDueMaintenanceSchedules = async () => {
    const [dueToEnter, dueToExit] = await Promise.all([
        categoryRepository.findDueToEnterMaintenance(),
        categoryRepository.findDueToExitMaintenance()
    ]);

    for (const category of dueToEnter) {
        await categoryRepository.applyScheduledEntry(category.id);
        notifyMaintenanceChange(category, "entered", category.maintenance_message);
    }

    for (const category of dueToExit) {
        await categoryRepository.applyScheduledExit(category.id);
        notifyMaintenanceChange(category, "exited", null);
    }

    // One bump for the whole batch, not one per transition - this cron
    // tick either changed nothing (common case, skip the Redis round
    // trip) or changed one-or-more departments, in which case a single
    // version bump already orphans every affected cached read.
    if (dueToEnter.length + dueToExit.length > 0) {
        await cache.bumpVersion(CACHE_NAMESPACE);
    }

    return dueToEnter.length + dueToExit.length;
};
