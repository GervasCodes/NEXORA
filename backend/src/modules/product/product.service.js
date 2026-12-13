const productRepository = require("./product.repository");
const categoryRepository = require("../category/category.repository");
const productVariantService = require("../productVariant/productVariant.service");
const productAlertService = require("../productAlert/productAlert.service");
const { uploadToCloudinary, deleteFromCloudinary } = require("../../utils/cloudinaryUpload");
const { stripImageMetadata } = require("../../utils/imageSanitize");
const { MAX_IMAGES_PER_PRODUCT, MAX_VIDEOS_PER_PRODUCT } = require("../../config/mediaLimits");
const { parsePriceRange, parseSellerId, parseLocation, parseMinRating } = require("../../utils/productFilters");
const { parseSort } = require("../../utils/productSort");
const stockLedger = require("../stock/stock.ledger");
const cache = require("../../utils/cache");
const sellerRepository = require("../seller/seller.repository");
const { assertSellerHasPin } = require("../../utils/pickupPin");

// namespace for cached browse/search reads below (listProducts
// + the two filter-dropdown endpoints). Deliberately excludes
// getProductBySlug (the product-detail page) - that's the page a shopper
// is on right before adding to cart, and its stock figure is closer to
// "live inventory" than a browse listing's is, so it stays on a direct DB
// read per the Phase RF5 plan.
const CACHE_NAMESPACE = "products";

// A separate namespace this module bumps into, not owns - product
// visibility changes (a new product going live, or an existing one being
// activated/deactivated) change what category.service.js's cached
// listDepartments/getDepartmentBySlug show (productCount, trending,
// recent), so those need invalidating too. Calling cache.bumpVersion
// directly here (instead of importing category.service.js) avoids a
// circular require - product.service.js already depends on
// category.repository.js directly for the same reason.
const CATEGORY_CACHE_NAMESPACE = "categories";

// Guards createProduct/updateProduct against a category_id for a disabled
// department (e.g. Services - see migration 055). The dropdown that feeds
// this (SellerProductForm.jsx -> GET /categories) already excludes
// inactive categories, so this only bites a direct/stale API call - but
// it's the authoritative check, not the UI hiding the option.
const assertCategoryIsActive = async (categoryId) => {
    const category = await categoryRepository.findById(categoryId);
    if (!category || !category.is_active) {
        throw Object.assign(new Error("Selected category is not available"), {
            code: "CATEGORY_UNAVAILABLE",
            status: 400
        });
    }
};

// Pre-order / made-to-order (Phase 8) - a product can only be flagged
// is_preorder if its store has the feature turned on (SellerStore.jsx's
// toggle, seller.service.js#updateSellerProfile). Schema allows it either
// way (see migration 106's comment); this is the actual gate, same
// "schema permits, service layer enforces" split assertCategoryIsActive
// above uses for category_id.
const assertSellerAcceptsPreorders = async (sellerId) => {
    const sellerRepository = require("../seller/seller.repository");
    const seller = await sellerRepository.findByUserId(sellerId);
    if (!seller || !seller.accepts_preorders) {
        throw Object.assign(new Error("Enable made-to-order in your store settings before marking a product as pre-order"), {
            code: "PREORDERS_NOT_ENABLED",
            status: 400
        });
    }
};

exports.createProduct = async (sellerId, data) => {
    // Phase 2: a listing is only useful if a driver can find the shop, so
    // publishing requires a store location. (Drafts can still be saved.)
    assertSellerHasPin(await sellerRepository.findByUserId(sellerId));

    await assertCategoryIsActive(data.category_id);

    if (data.is_preorder) {
        await assertSellerAcceptsPreorders(sellerId);
    }

    // Revenue & Product Enhancements roadmap: a seller's subscription
    // plan caps how many active listings (products + services combined)
    // they can have - see subscription.service.js#canCreateListing. The
    // Free plan's own seeded limit (20) applies if the seller has never
    // subscribed to anything.
    const subscriptionService = require("../subscription/subscription.service");
    const listingCheck = await subscriptionService.canCreateListing(sellerId);
    if (!listingCheck.allowed) {
        throw Object.assign(new Error(listingCheck.message), {
            code: "LISTING_LIMIT_REACHED",
            status: 403
        });
    }

    const slug = data.name
        .toLowerCase()
        .trim()
        .replace(/\s+/g, "-")
        .replace(/[^\w-]/g, "");

    const productId = await productRepository.create({
        seller_id: sellerId,
        category_id: data.category_id,
        name: data.name,
        slug,
        description: data.description,
        price: data.price,
        discount_price: data.discount_price,
        stock: data.stock || 0,
        brand: data.brand,
        product_condition: data.product_condition || "new",
        is_preorder: Boolean(data.is_preorder),
        preorder_lead_time_days: data.preorder_lead_time_days || null
    });

    // New products change the browse/search result set and the owning
    // department's productCount/trending/recent - bump both namespaces.
    await Promise.all([
        cache.bumpVersion(CACHE_NAMESPACE),
        cache.bumpVersion(CATEGORY_CACHE_NAMESPACE)
    ]);

    // Follow-store notifications (UI/UX remediation) -
    // fire-and-forget, deliberately not awaited (same reasoning as
    // every other "notify someone" call in this codebase).
    const storeService = require("../store/store.service");
    storeService.notifyFollowersOfNewListing(sellerId, { name: data.name, slug }).catch(() => {});

    return {
        productId,
        slug
    };
};

exports.listProducts = async (query) => {
    const page = Math.max(1, parseInt(query.page) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(query.limit) || 12));
    const { min, max } = parsePriceRange(query.min_price, query.max_price);

    const filters = {
        categoryId: query.category_id || null,
        search: query.search || null,
        minPrice: min,
        maxPrice: max,
        sellerId: parseSellerId(query.seller_id),
        region: parseLocation(query.region),
        minRating: parseMinRating(query.min_rating),
        sort: parseSort(query.sort),
        inStock: query.in_stock === "1" || query.in_stock === "true",
        onSale: query.on_sale === "1" || query.on_sale === "true",
        verifiedOnly: query.verified === "1" || query.verified === "true",
        // Phase 5B: the swipe feed asks for a compact media list per product.
        includeMedia: query.include_media === "1" || query.include_media === "true",
        page,
        limit
    };

    const { rows, total } = await cache.getOrSet(
        CACHE_NAMESPACE,
        { fn: "listProducts", ...filters },
        () => productRepository.findAll(filters)
    );

    return {
        products: rows,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit))
        }
    };
};

// Filter-dropdown data : every seller with at least one active
// product, optionally narrowed to a single category/department.
exports.listFilterSellers = async (query) => {
    const categoryId = query.category_id || null;
    return cache.getOrSet(
        CACHE_NAMESPACE,
        { fn: "listFilterSellers", categoryId },
        () => productRepository.findFilterSellers({ categoryId })
    );
};

// Filter-dropdown data : every region with at least one active
// product, optionally narrowed to a single category/department.
exports.listFilterRegions = async (query) => {
    const categoryId = query.category_id || null;
    return cache.getOrSet(
        CACHE_NAMESPACE,
        { fn: "listFilterRegions", categoryId },
        () => productRepository.findFilterRegions({ categoryId })
    );
};

exports.getProductBySlug = async (slug) => {
    const product = await productRepository.findBySlug(slug);

    if (!product) {
        throw new Error("Product not found");
    }

    // Images and videos load together since the product-detail page needs
    // both on first render.
    const [images, videos] = await Promise.all([
        productRepository.findImagesByProductId(product.id),
        productRepository.findVideosByProductId(product.id)
    ]);

    // Variants ( UI/UX remediation) - only queried for products
    // that actually have them (has_variants flag, see migration 095),
    // so the common single-SKU product page doesn't pay for three extra
    // empty-result queries.
    const variantData = product.has_variants
        ? await productVariantService.getForProduct(product.id)
        : { options: [], variants: [] };

    return { ...product, images, videos, ...variantData };
};

exports.addProductImage = async (sellerId, productId, file, isPrimary) => {
    const product = await productRepository.findById(productId);

    if (!product || product.seller_id !== sellerId) {
        throw new Error("Product not found");
    }

    const existingCount = await productRepository.countExistingImages(productId);

    if (existingCount >= MAX_IMAGES_PER_PRODUCT) {
        throw new Error(`A product can have at most ${MAX_IMAGES_PER_PRODUCT} photos`);
    }

    // Strip EXIF/GPS before the photo leaves our server.
    const cleanBuffer = await stripImageMetadata(file.buffer);
    const result = await uploadToCloudinary(cleanBuffer, "products");
    const displayOrder = await productRepository.nextImageOrder(productId);

    // First image uploaded for a product is automatically the primary one
    const primary = existingCount === 0 ? true : Boolean(isPrimary);

    const imageId = await productRepository.addProductImage(
        productId,
        result.secure_url,
        primary,
        displayOrder
    );

    await cache.bumpVersion(CACHE_NAMESPACE);

    return { id: imageId, imageUrl: result.secure_url, isPrimary: primary };
};

// Ownership check shared by delete/set-primary/reorder below - throws the
// same "Product not found" a mismatched/foreign product_id would give,
// rather than leaking whether the id exists under a different seller.
const assertOwnsProduct = async (sellerId, productId) => {
    const product = await productRepository.findById(productId);
    if (!product || product.seller_id !== sellerId) {
        throw new Error("Product not found");
    }
    return product;
};

exports.deleteProductImage = async (sellerId, productId, imageId) => {
    await assertOwnsProduct(sellerId, productId);

    const image = await productRepository.findImageById(productId, imageId);
    if (!image) {
        throw new Error("Photo not found");
    }

    await productRepository.deleteProductImage(productId, imageId);
    // Best effort - never fails the request.
    deleteFromCloudinary(image.image_url, "image");

    // Deleting the primary photo would otherwise leave the product with
    // no primary image at all (browse cards / product-detail hero both
    // expect exactly one, when any exist) - promote whichever remains
    // first in display order.
    if (image.is_primary) {
        await productRepository.promoteEarliestImageToPrimary(productId);
    }

    await cache.bumpVersion(CACHE_NAMESPACE);
};

exports.setPrimaryImage = async (sellerId, productId, imageId) => {
    await assertOwnsProduct(sellerId, productId);

    const image = await productRepository.findImageById(productId, imageId);
    if (!image) {
        throw new Error("Photo not found");
    }

    await productRepository.setPrimaryImage(productId, imageId);
    await cache.bumpVersion(CACHE_NAMESPACE);
};

// `orderedIds` reflects the seller's desired top-to-bottom order; each id
// is only re-numbered if it actually belongs to this product (the
// `AND product_id = ?` in the UPDATE), so a stray/foreign id in the array
// is silently ignored rather than able to touch another product's rows.
exports.reorderProductImages = async (sellerId, productId, orderedIds) => {
    await assertOwnsProduct(sellerId, productId);
    await productRepository.reorderProductImages(productId, orderedIds);
    await cache.bumpVersion(CACHE_NAMESPACE);
};

// Product Videos. Same ownership check as addProductImage,
// plus a small per-product cap (unlike photos, which have no cap) -
// video is the most storage/bandwidth-expensive media type a seller can
// upload here, so a hard ceiling keeps one listing from growing an
// unbounded video library.

exports.addProductVideo = async (sellerId, productId, file) => {
    const product = await productRepository.findById(productId);

    if (!product || product.seller_id !== sellerId) {
        throw new Error("Product not found");
    }

    const existingCount = await productRepository.countExistingVideos(productId);

    if (existingCount >= MAX_VIDEOS_PER_PRODUCT) {
        throw new Error(`A product can have at most ${MAX_VIDEOS_PER_PRODUCT} videos`);
    }

    const result = await uploadToCloudinary(file.buffer, "products/videos", "video");

    const displayOrder = await productRepository.nextVideoOrder(productId);
    const videoId = await productRepository.addProductVideo(productId, result.secure_url, displayOrder);
    await cache.bumpVersion(CACHE_NAMESPACE);

    return { id: videoId, videoUrl: result.secure_url };
};

exports.deleteProductVideo = async (sellerId, productId, videoId) => {
    await assertOwnsProduct(sellerId, productId);
    const video = await productRepository.findVideoById(productId, videoId);
    const deleted = await productRepository.deleteProductVideo(productId, videoId);
    if (!deleted) {
        throw new Error("Video not found");
    }
    if (video) deleteFromCloudinary(video.video_url, "video");
    await cache.bumpVersion(CACHE_NAMESPACE);
};

exports.reorderProductVideos = async (sellerId, productId, orderedIds) => {
    await assertOwnsProduct(sellerId, productId);
    await productRepository.reorderProductVideos(productId, orderedIds);
    await cache.bumpVersion(CACHE_NAMESPACE);
};

exports.getMyProducts = async (sellerId, query = {}) => {
    const page = Math.max(1, parseInt(query.page) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(query.limit) || 20));

    const { rows, total } = await productRepository.findAllBySeller({
        sellerId,
        search: query.search || null,
        categoryId: query.category_id || null,
        status: query.status || null,
        page,
        limit
    });

    return {
        products: rows,
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }
    };
};

// Bulk counterpart of setProductActiveBySeller below - ownership is
// enforced in the repository's UPDATE itself (seller_id in the WHERE
// clause), not by loading and checking each row first.
exports.bulkSetProductActiveBySeller = async (sellerId, productIds, isActive) => {
    const ids = [...new Set((productIds || []).map(Number))].filter((id) => Number.isInteger(id) && id > 0);

    if (!ids.length) {
        throw new Error("No products selected");
    }

    await productRepository.setActiveBulkBySeller(sellerId, ids, isActive);

    await Promise.all([
        cache.bumpVersion(CACHE_NAMESPACE),
        cache.bumpVersion(CATEGORY_CACHE_NAMESPACE)
    ]);

    return { updated: ids.length };
};

// (UI/UX remediation) - bulk price adjustment, same
// ids-dedup-and-validate shape as bulkSetProductActiveBySeller above.
exports.bulkAdjustPriceBySeller = async (sellerId, productIds, adjustType, adjustValue) => {
    const ids = [...new Set((productIds || []).map(Number))].filter((id) => Number.isInteger(id) && id > 0);

    if (!ids.length) {
        throw new Error("No products selected");
    }
    if (!["percent", "flat"].includes(adjustType)) {
        throw new Error("Invalid adjustment type");
    }
    const value = Number(adjustValue);
    if (!Number.isFinite(value) || value === 0) {
        throw new Error("Enter a non-zero adjustment");
    }

    await productRepository.adjustPriceBulkBySeller(sellerId, ids, adjustType, value);

    await Promise.all([
        cache.bumpVersion(CACHE_NAMESPACE),
        cache.bumpVersion(CATEGORY_CACHE_NAMESPACE)
    ]);

    return { updated: ids.length };
};

exports.getMyProductById = async (sellerId, productId) => {
    const product = await productRepository.findById(productId);

    if (!product || product.seller_id !== sellerId) {
        throw new Error("Product not found");
    }

    const [images, videos] = await Promise.all([
        productRepository.findImagesByProductId(productId),
        productRepository.findVideosByProductId(productId)
    ]);

    return { ...product, images, videos };
};

exports.updateProduct = async (sellerId, productId, data) => {
    const product = await productRepository.findById(productId);

    if (!product || product.seller_id !== sellerId) {
        throw new Error("Product not found");
    }

    if (data.category_id) {
        await assertCategoryIsActive(data.category_id);
    }

    // Only re-check the store gate when this edit is actually turning
    // pre-order on (data.is_preorder === true) - an edit that leaves an
    // already-pre-order product's flag untouched, or one that turns it
    // off, doesn't need the store to currently have the feature enabled.
    if (data.is_preorder) {
        await assertSellerAcceptsPreorders(sellerId);
    }

    // Stock edits go through the stock ledger (locked relative delta + a ledger
    // row), never a raw overwrite. Variant products keep stock on the variants.
    const { stock: requestedStock, stock_baseline: stockBaseline, ...fields } = data;
    if (requestedStock !== undefined && requestedStock !== "" && !product.has_variants) {
        await stockLedger.withTransaction(async (connection) => {
            const target = await stockLedger.lockByProduct(connection, sellerId, Number(productId), null, { createdBy: sellerId });
            await stockLedger.setStock(connection, target, requestedStock, {
                baseline: stockBaseline,
                type: "correction",
                reason: "Product edit",
                refType: "product_edit",
                createdBy: sellerId
            });
        });
    }

    await productRepository.update(productId, fields);

    const cacheBumps = [cache.bumpVersion(CACHE_NAMESPACE)];
    // Only bump the categories namespace when the edit could actually
    // change a department's cached counts/trending/recent lists - a
    // category move changes two departments' membership; a name/price/
    // description-only edit doesn't change any department's product
    // count and is a small enough drift for the department cards' own
    // 30-60s TTL to absorb.
    if (data.category_id && data.category_id !== product.category_id) {
        cacheBumps.push(cache.bumpVersion(CATEGORY_CACHE_NAMESPACE));
    }
    await Promise.all(cacheBumps);

    const updated = await productRepository.findById(productId);

    // Back-in-stock / price-drop alerts ( UI/UX remediation) -
    // fire-and-forget, deliberately not awaited (same reasoning as
    // every other "notify someone" call in this codebase - see
    // productAlert.service.js's own comment). Compares this edit's old
    // vs new values, not just the new value, so these only fire on an
    // actual 0->positive stock transition or a genuine price decrease,
    // never re-fire on an unrelated edit of an already-in-stock/
    // already-cheap product.
    productAlertService.checkAndNotifyStockChange(updated, Number(product.stock)).catch(() => {});
    productAlertService.checkAndNotifyPriceChange(
        updated,
        Number(product.discount_price ?? product.price)
    ).catch(() => {});

    return updated;
};

exports.setProductActiveBySeller = async (sellerId, productId, isActive) => {
    const product = await productRepository.findById(productId);

    if (!product || product.seller_id !== sellerId) {
        throw new Error("Product not found");
    }

    await productRepository.setActive(productId, isActive);

    // Activating/deactivating changes both the browse/search result set
    // and the owning department's live productCount/trending/recent.
    await Promise.all([
        cache.bumpVersion(CACHE_NAMESPACE),
        cache.bumpVersion(CATEGORY_CACHE_NAMESPACE)
    ]);
};

// Drafts (Phase 13a). A draft is a product row with is_draft = TRUE and
// is_active = FALSE, so buyer queries and the listing-limit count never see
// it. Publishing re-runs the same gates createProduct uses.
const DRAFT_FIELDS = [
    "name", "description", "price", "discount_price", "stock", "brand",
    "product_condition", "category_id", "is_preorder", "preorder_lead_time_days"
];
// Empty strings in these clear the column; in the rest they mean "not sent".
const NULLABLE_DRAFT_FIELDS = new Set([
    "description", "discount_price", "brand", "category_id", "preorder_lead_time_days"
]);

const pickDraftFields = (data) => {
    const picked = {};
    for (const key of DRAFT_FIELDS) {
        const value = data[key];
        if (value === undefined) continue;
        if (value === "") {
            if (NULLABLE_DRAFT_FIELDS.has(key)) picked[key] = null;
            continue;
        }
        picked[key] = value;
    }
    return picked;
};

const slugifyName = (name) => name
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^\w-]/g, "");

const loadOwnedDraft = async (sellerId, productId) => {
    const product = await productRepository.findById(productId);
    if (!product || product.seller_id !== sellerId) {
        throw Object.assign(new Error("Product not found"), { status: 404 });
    }
    if (!product.is_draft) {
        throw Object.assign(new Error("This product is already published - edit it from your product list"), {
            code: "NOT_A_DRAFT",
            status: 409
        });
    }
    return product;
};

exports.createDraft = async (sellerId, data) => {
    const name = typeof data.name === "string" ? data.name.trim() : "";
    if (name.length < 3) {
        throw Object.assign(new Error("Enter a product name (at least 3 characters) to start saving"), {
            code: "DRAFT_NAME_REQUIRED",
            status: 400
        });
    }
    const picked = pickDraftFields({ ...data, name });
    if (picked.category_id) {
        await assertCategoryIsActive(picked.category_id);
    }

    // Placeholder slug: the real one is derived from the name at publish
    // time, so a draft never collides with a live product's slug.
    const productId = await productRepository.createDraft({
        seller_id: sellerId,
        category_id: picked.category_id ?? null,
        name,
        slug: `draft-${require("crypto").randomBytes(8).toString("hex")}`
    });

    return { productId };
};

exports.saveDraft = async (sellerId, productId, data) => {
    await loadOwnedDraft(sellerId, productId);
    const picked = pickDraftFields(data);
    if (picked.name !== undefined) {
        picked.name = picked.name.trim();
    }
    if (picked.category_id) {
        await assertCategoryIsActive(picked.category_id);
    }
    await productRepository.updateDraftFields(productId, picked);
    return { productId };
};

exports.publishDraft = async (sellerId, productId, data) => {
    const draft = await loadOwnedDraft(sellerId, productId);
    const merged = { ...draft, ...pickDraftFields(data) };

    const name = typeof merged.name === "string" ? merged.name.trim() : "";
    if (name.length < 3) {
        throw Object.assign(new Error("Product name is too short"), { code: "PRODUCT_INCOMPLETE", status: 400 });
    }
    const price = Number(merged.price);
    if (merged.price === null || merged.price === "" || Number.isNaN(price) || price < 0) {
        throw Object.assign(new Error("Enter a valid price"), { code: "PRODUCT_INCOMPLETE", status: 400 });
    }
    if (!merged.category_id) {
        throw Object.assign(new Error("Choose a category"), { code: "PRODUCT_INCOMPLETE", status: 400 });
    }
    await assertCategoryIsActive(merged.category_id);

    // Phase 2: publishing needs a store location (see createProduct).
    assertSellerHasPin(await sellerRepository.findByUserId(sellerId));

    if (merged.is_preorder) {
        await assertSellerAcceptsPreorders(sellerId);
    }

    // Same listing cap as createProduct. Drafts are not counted, so this is
    // the first point where a draft starts using a listing slot.
    const subscriptionService = require("../subscription/subscription.service");
    const listingCheck = await subscriptionService.canCreateListing(sellerId);
    if (!listingCheck.allowed) {
        throw Object.assign(new Error(listingCheck.message), {
            code: "LISTING_LIMIT_REACHED",
            status: 403
        });
    }

    const fields = { ...pickDraftFields(merged), name, slug: slugifyName(name) };

    let published;
    try {
        published = await productRepository.publishDraft(productId, fields);
    } catch (error) {
        if (error && error.code === "ER_DUP_ENTRY") {
            throw Object.assign(new Error("Another product already uses this name - change the name and try again"), {
                code: "SLUG_TAKEN",
                status: 409
            });
        }
        throw error;
    }
    if (!published) {
        throw Object.assign(new Error("This product was already published"), { code: "NOT_A_DRAFT", status: 409 });
    }

    await Promise.all([
        cache.bumpVersion(CACHE_NAMESPACE),
        cache.bumpVersion(CATEGORY_CACHE_NAMESPACE)
    ]);

    const storeService = require("../store/store.service");
    storeService.notifyFollowersOfNewListing(sellerId, { name, slug: fields.slug }).catch(() => {});

    return { productId, slug: fields.slug };
};
