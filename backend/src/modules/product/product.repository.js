const db = require("../../config/db");
const { VERIFIED_BADGE_SELECT, VERIFIED_BADGE_ORDER, VERIFIED_BADGE_SQL } = require("../../utils/verifiedBadge");
// (Backend N+1 Fixes & Read Replica Adoption): read-heavy,
// lag-tolerant browsing queries only - see the comment above each swapped
// function below for why that specific one is safe. Everything else in
// this file (writes, and any read used in a read-after-write or
// pre-write-validation context - e.g. findById, reused by updateProduct's
// trailing re-fetch) deliberately stays on the primary `db` pool. Per
// docs/SCALABILITY_REPORT.md §3: if DB_READ_HOST isn't set, dbRead IS the
// primary pool, so this is a no-op until a replica actually exists.
const dbRead = require("../../config/dbRead");
const { buildProductSearchPlan } = require("../../utils/productSearch");
const { buildPriceSellerConditions, buildLocationRatingConditions } = require("../../utils/productFilters");
const { buildOrderByClause } = require("../../utils/productSort");

exports.create = async (data) => {
    const {
        seller_id,
        category_id,
        name,
        slug,
        description,
        price,
        discount_price,
        stock,
        brand,
        product_condition,
        is_preorder,
        preorder_lead_time_days
    } = data;

    const [result] = await db.query(
        `INSERT INTO products 
        (seller_id, category_id, name, slug, description, price, discount_price, stock, brand, product_condition, is_preorder, preorder_lead_time_days)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            seller_id,
            category_id,
            name,
            slug,
            description,
            price,
            discount_price,
            stock,
            brand,
            product_condition,
            is_preorder ? 1 : 0,
            preorder_lead_time_days || null
        ]
    );

    return result.insertId;
};
exports.addProductImage = async (
    productId,
    imageUrl,
    isPrimary,
    displayOrder
) => {

    const [result] = await db.query(
        `INSERT INTO product_images
        (product_id, image_url, is_primary, display_order)
        VALUES (?, ?, ?, ?)`,
        [
            productId,
            imageUrl,
            isPrimary,
            displayOrder
        ]
    );

    return result.insertId;
};

exports.findById = async (productId) => {
    const [rows] = await db.query("SELECT * FROM products WHERE id = ?", [productId]);
    return rows[0];
};

// Public catalog listing: active products only, with primary image,
// store name, and rating summary. Supports search/category/price
// range/seller filters, plus pagination.
// Search matches product name/brand/description, the category name, AND
// the seller's store name, so typing "phones" surfaces every phone-category
// product across all stores even if the word never appears in an individual
// product's name, and typing a store's name surfaces its whole catalog even
// if that name never appears in any single product's name/brand/description.
//
// minPrice/maxPrice/sellerId, region/minRat,
// and sort  are expected to already be parsed/validated by
// utils/productFilters.js / utils/productSort.js - this function just
// applies whatever it's given. `sp.region` is also now part of the
// SELECT (Phase 4B) so the card can show a seller's location alongside
// rating/badge, not just filter by it.
//
// public product browsing/search (GET /products) - the
// canonical "read-heavy, lag-tolerant, no read-after-write" case from
// docs/SCALABILITY_REPORT.md §3. Nothing in this request path writes
// then re-reads through this function.
// Phase 5B: compact media list for the swipe feed, so it doesn't need one
// product-detail request per slide. ONE extra query for the whole page of
// products (not N+1): videos first (by display_order), then photos (by
// display_order) - the schema has no shared order across the two tables.
// Each product keeps at most FEED_MEDIA_CAP items; media_count is the real
// total so the UI can say "2/12" truthfully. Opt-in (include_media=1) so
// other list consumers don't pay for the extra payload.
const FEED_MEDIA_CAP = 10;

const attachFeedMedia = async (rows) => {
    if (!rows.length) return rows;
    const ids = rows.map((r) => r.id);
    const [mediaRows] = await dbRead.query(
        `SELECT product_id, 'video' AS type, video_url AS url, display_order, id, 0 AS kind_order
            FROM product_videos WHERE product_id IN (?)
         UNION ALL
         SELECT product_id, 'image' AS type, image_url AS url, display_order, id, 1 AS kind_order
            FROM product_images WHERE product_id IN (?)
         ORDER BY product_id, kind_order, display_order, id`,
        [ids, ids]
    );

    const byProduct = new Map();
    for (const m of mediaRows) {
        if (!m.url) continue;
        if (!byProduct.has(m.product_id)) byProduct.set(m.product_id, []);
        byProduct.get(m.product_id).push(m);
    }
    for (const row of rows) {
        const all = byProduct.get(row.id) || [];
        row.media_count = all.length;
        row.media = all.slice(0, FEED_MEDIA_CAP).map((m) => ({
            type: m.type,
            url: m.url,
            poster: m.type === "video" ? row.image_url || null : null
        }));
    }
    return rows;
};
exports.FEED_MEDIA_CAP = FEED_MEDIA_CAP;

exports.findAll = async ({ categoryId, search, minPrice, maxPrice, sellerId, region, minRating, sort, inStock, onSale, verifiedOnly, includeMedia, page, limit }) => {
    const offset = (page - 1) * limit;
    const conditions = ["p.is_active = 1"];
    const params = [];
    const selectExtra = [];

    if (categoryId) {
        conditions.push("p.category_id = ?");
        params.push(categoryId);
    }

    const priceSeller = buildPriceSellerConditions({ minPrice, maxPrice, sellerId });
    conditions.push(...priceSeller.conditions);
    params.push(...priceSeller.params);

    const locationRating = buildLocationRatingConditions({ region, minRating });
    conditions.push(...locationRating.conditions);
    params.push(...locationRating.params);

    if (inStock) conditions.push("p.stock > 0");
    if (onSale) conditions.push("p.discount_price IS NOT NULL AND p.discount_price < p.price");
    if (verifiedOnly) conditions.push(VERIFIED_BADGE_SQL);

    // See utils/productSearch.js for why this is BOOLEAN MODE + prefix
    // wildcards rather than NATURAL LANGUAGE MODE, and why 1-2 char terms
    // still fall back to a plain LIKE scan.
    const searchPlan = buildProductSearchPlan(search);

    if (searchPlan.mode === "fulltext") {
        conditions.push(
            "(MATCH(p.name, p.brand, p.description) AGAINST (? IN BOOLEAN MODE) OR c.name LIKE ? OR sp.store_name LIKE ?)"
        );
        params.push(searchPlan.booleanQuery, `%${searchPlan.raw}%`, `%${searchPlan.raw}%`);
        selectExtra.push("MATCH(p.name, p.brand, p.description) AGAINST (? IN BOOLEAN MODE) AS relevance");
    } else if (searchPlan.mode === "like") {
        conditions.push("(p.name LIKE ? OR p.brand LIKE ? OR p.description LIKE ? OR c.name LIKE ? OR sp.store_name LIKE ?)");
        params.push(`%${searchPlan.raw}%`, `%${searchPlan.raw}%`, `%${searchPlan.raw}%`, `%${searchPlan.raw}%`, `%${searchPlan.raw}%`);
    }

    // An explicit `sort`always wins; with none given, this
    // falls back to relevance-first when a FULLTEXT search is active
    // (selectExtra is only non-empty in that branch), or newest-first
    // otherwise - the same default ordering the listing had before Phase
    // 3C introduced explicit sorting.
    const orderBy = buildOrderByClause(sort, selectExtra.length > 0);

    const whereClause = conditions.join(" AND ");
    // relevance needs its own copy of the boolean-mode query (used once in
    // SELECT, once in WHERE) - only present when the FULLTEXT branch ran.
    const relevanceParam = selectExtra.length ? [searchPlan.booleanQuery] : [];

    const [rows] = await dbRead.query(
        `SELECT
            p.id, p.name, p.slug, p.price, p.discount_price, p.stock, p.brand, p.created_at,
            sp.store_name, sp.store_slug, sp.is_verified, sp.is_business_verified, ${VERIFIED_BADGE_SELECT}, sp.region,
            ${selectExtra.length ? selectExtra.join(", ") + "," : ""}
            (
                SELECT pi.image_url FROM product_images pi
                WHERE pi.product_id = p.id AND pi.is_primary = 1
                LIMIT 1
            ) AS image_url,
            (SELECT AVG(r.rating) FROM reviews r WHERE r.product_id = p.id) AS average_rating,
            (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id) AS review_count,
            (SELECT pv.video_url FROM product_videos pv WHERE pv.product_id = p.id ORDER BY pv.display_order, pv.id LIMIT 1) AS first_video_url,
            EXISTS (SELECT 1 FROM product_videos pv2 WHERE pv2.product_id = p.id) AS has_video
        FROM products p
        JOIN seller_profiles sp ON sp.user_id = p.seller_id
        LEFT JOIN categories c ON c.id = p.category_id
        WHERE ${whereClause}
        ORDER BY ${orderBy}
        LIMIT ? OFFSET ?`,
        [...relevanceParam, ...params, limit, offset]
    );

    const [[{ total }]] = await dbRead.query(
        `SELECT COUNT(*) AS total
        FROM products p
        JOIN seller_profiles sp ON sp.user_id = p.seller_id
        LEFT JOIN categories c ON c.id = p.category_id
        WHERE ${whereClause}`,
        params
    );

    if (includeMedia) await attachFeedMedia(rows);

    return { rows, total };
};

// Distinct sellers with at least one active product, for the "Store"
// filter dropdown . Optionally scoped to a category, so a
// department page only offers sellers who actually sell in it instead of
// the entire platform's seller list.
//
//filter-dropdown population for the browse UI - same
// read-heavy, lag-tolerant, cache-wrapped-at-the-service-layer shape as
// findAll above.
exports.findFilterSellers = async ({ categoryId }) => {
    const conditions = ["p.is_active = 1"];
    const params = [];

    if (categoryId) {
        conditions.push("p.category_id = ?");
        params.push(categoryId);
    }

    const [rows] = await dbRead.query(
        `SELECT DISTINCT sp.user_id AS id, sp.store_name
        FROM products p
        JOIN seller_profiles sp ON sp.user_id = p.seller_id
        WHERE ${conditions.join(" AND ")}
        ORDER BY sp.store_name ASC`,
        params
    );

    return rows;
};

// Distinct seller regions with at least one active product, for the
// "Location" filter dropdown . Optionally scoped to a
// category, same reasoning as findFilterSellers above. sp.region is
// free-text (set by the seller in Store settings) and NULL for any
// seller who hasn't set one - those are excluded here since "" isn't a
// meaningful option in a location dropdown.
//
// Phase 5: same reasoning as findFilterSellers just above.
exports.findFilterRegions = async ({ categoryId }) => {
    const conditions = ["p.is_active = 1", "sp.region IS NOT NULL", "sp.region != ''"];
    const params = [];

    if (categoryId) {
        conditions.push("p.category_id = ?");
        params.push(categoryId);
    }

    const [rows] = await dbRead.query(
        `SELECT DISTINCT sp.region
        FROM products p
        JOIN seller_profiles sp ON sp.user_id = p.seller_id
        WHERE ${conditions.join(" AND ")}
        ORDER BY sp.region ASC`,
        params
    );

    return rows.map((row) => row.region);
};

// Public product detail by slug: full info + all images + store + ratings
//
// single call site (product.service.js#getProductBySlug, the
// public ProductDetail page) - confirmed via grep before moving this,
// not assumed. No read-after-write use anywhere in this file.
exports.findBySlug = async (slug) => {
    const [rows] = await dbRead.query(
        `SELECT
            p.*,
            sp.store_name, sp.store_slug, sp.is_verified, sp.is_business_verified, ${VERIFIED_BADGE_SELECT},
            c.name AS category_name, c.slug AS category_slug,
            (SELECT AVG(r.rating) FROM reviews r WHERE r.product_id = p.id) AS average_rating,
            (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id) AS review_count
        FROM products p
        JOIN seller_profiles sp ON sp.user_id = p.seller_id
        LEFT JOIN categories c ON c.id = p.category_id
        WHERE p.slug = ? AND p.is_active = 1`,
        [slug]
    );

    return rows[0];
};

exports.findImagesByProductId = async (productId) => {
    const [rows] = await db.query(
        `SELECT id, image_url, is_primary, display_order
        FROM product_images
        WHERE product_id = ?
        ORDER BY display_order ASC`,
        [productId]
    );
    return rows;
};

exports.countExistingImages = async (productId) => {
    const [rows] = await db.query(
        "SELECT COUNT(*) AS count FROM product_images WHERE product_id = ?",
        [productId]
    );
    return rows[0].count;
};

// (Seller Product Management): delete/set-primary/reorder controls
// for photos already uploaded. `product_id` is included in every WHERE
// clause here (not just `id`) so these can't be used to touch another
// seller's row even if an id were guessed/reused across products - the
// service layer additionally confirms the product itself belongs to the
// requesting seller before calling any of these.
exports.findImageById = async (productId, imageId) => {
    const [rows] = await db.query(
        "SELECT id, image_url, is_primary, display_order FROM product_images WHERE id = ? AND product_id = ?",
        [imageId, productId]
    );
    return rows[0];
};

exports.deleteProductImage = async (productId, imageId) => {
    const [result] = await db.query(
        "DELETE FROM product_images WHERE id = ? AND product_id = ?",
        [imageId, productId]
    );
    return result.affectedRows > 0;
};

exports.hasPrimaryImage = async (productId) => {
    const [rows] = await db.query(
        "SELECT id FROM product_images WHERE product_id = ? AND is_primary = 1 LIMIT 1",
        [productId]
    );
    return rows.length > 0;
};

// Promotes the earliest-remaining photo (by display_order) to primary -
// used after deleting whichever photo was previously the primary one, so
// a product never ends up with zero primary images (findAll's browse-card
// image_url subquery, and the product-detail hero, both assume exactly
// one primary photo when any exist).
exports.promoteEarliestImageToPrimary = async (productId) => {
    const [rows] = await db.query(
        "SELECT id FROM product_images WHERE product_id = ? ORDER BY display_order ASC LIMIT 1",
        [productId]
    );
    if (!rows[0]) return;
    await db.query(
        "UPDATE product_images SET is_primary = 1 WHERE id = ?",
        [rows[0].id]
    );
};

exports.setPrimaryImage = async (productId, imageId) => {
    await db.query(
        "UPDATE product_images SET is_primary = (id = ?) WHERE product_id = ?",
        [imageId, productId]
    );
};

// Shared by the three reorder exports below - `table` is always one of
// the three hardcoded literals passed at each call site, never user
// input, so there's no injection surface despite the string interpolation.
const reorderMediaDisplayOrder = async (table, productId, orderedIds) => {
    // Phase 4: one transaction so a failure part-way can't leave the gallery
    // half re-ordered with duplicate display_order values.
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        for (let index = 0; index < orderedIds.length; index += 1) {
            await conn.query(
                `UPDATE ${table} SET display_order = ? WHERE id = ? AND product_id = ?`,
                [index, orderedIds[index], productId]
            );
        }
        await conn.commit();
    } catch (err) {
        await conn.rollback();
        throw err;
    } finally {
        conn.release();
    }
};

// Phase 4: next free position = MAX + 1, not COUNT. After a delete the old
// COUNT-based value collided with an existing row's display_order.
const nextDisplayOrder = async (table, productId) => {
    const [rows] = await db.query(
        `SELECT COALESCE(MAX(display_order), -1) + 1 AS next FROM ${table} WHERE product_id = ?`,
        [productId]
    );
    return Number(rows[0].next);
};
exports.nextImageOrder = (productId) => nextDisplayOrder("product_images", productId);
exports.nextVideoOrder = (productId) => nextDisplayOrder("product_videos", productId);

exports.findVideoById = async (productId, videoId) => {
    const [rows] = await db.query(
        "SELECT id, video_url, display_order FROM product_videos WHERE id = ? AND product_id = ?",
        [videoId, productId]
    );
    return rows[0];
};

exports.reorderProductImages = (productId, orderedIds) =>
    reorderMediaDisplayOrder("product_images", productId, orderedIds);

// Seller's own catalog - includes inactive products, unlike the public listing
// Product Videos. Mirrors addProductImage/findImagesByProductId/
// countExistingImages above, minus is_primary (see migration 044's comment
// for why videos don't have a "cover" concept).
exports.addProductVideo = async (productId, videoUrl, displayOrder) => {
    const [result] = await db.query(
        `INSERT INTO product_videos
        (product_id, video_url, display_order)
        VALUES (?, ?, ?)`,
        [
            productId,
            videoUrl,
            displayOrder
        ]
    );

    return result.insertId;
};

exports.findVideosByProductId = async (productId) => {
    const [rows] = await db.query(
        `SELECT id, video_url, display_order
        FROM product_videos
        WHERE product_id = ?
        ORDER BY display_order ASC`,
        [productId]
    );
    return rows;
};

exports.countExistingVideos = async (productId) => {
    const [rows] = await db.query(
        "SELECT COUNT(*) AS count FROM product_videos WHERE product_id = ?",
        [productId]
    );
    return rows[0].count;
};

exports.deleteProductVideo = async (productId, videoId) => {
    const [result] = await db.query(
        "DELETE FROM product_videos WHERE id = ? AND product_id = ?",
        [videoId, productId]
    );
    return result.affectedRows > 0;
};

exports.reorderProductVideos = (productId, orderedIds) =>
    reorderMediaDisplayOrder("product_videos", productId, orderedIds);

// Seller's own product list, with the same search/category/status/
// pagination shape admin.repository.js#findAllProducts uses (search plan,
// LIMIT/OFFSET, separate COUNT(*)) - see that function's comment. Scoped
// to a single seller_id throughout, so there's no is_active/status
// ambiguity to resolve: "active"/"inactive" here just means this
// seller's own listing, never anyone else's.
exports.findAllBySeller = async ({ sellerId, search, categoryId, status, page, limit }) => {
    const offset = (page - 1) * limit;
    const conditions = ["p.seller_id = ?"];
    const params = [sellerId];

    if (categoryId) {
        conditions.push("p.category_id = ?");
        params.push(categoryId);
    }

    if (status === "active") {
        conditions.push("p.is_active = 1");
    } else if (status === "inactive") {
        conditions.push("p.is_active = 0");
    }

    const searchPlan = buildProductSearchPlan(search);
    if (searchPlan.mode === "fulltext") {
        conditions.push("MATCH(p.name, p.brand, p.description) AGAINST (? IN BOOLEAN MODE)");
        params.push(searchPlan.booleanQuery);
    } else if (searchPlan.mode === "like") {
        conditions.push("(p.name LIKE ? OR p.brand LIKE ? OR p.description LIKE ?)");
        params.push(`%${searchPlan.raw}%`, `%${searchPlan.raw}%`, `%${searchPlan.raw}%`);
    }

    const whereClause = conditions.join(" AND ");

    const [rows] = await db.query(
        `SELECT
            p.id, p.name, p.slug, p.price, p.discount_price, p.stock,
            p.is_active, p.created_at,
            (
                SELECT pi.image_url FROM product_images pi
                WHERE pi.product_id = p.id AND pi.is_primary = 1
                LIMIT 1
            ) AS image_url
        FROM products p
        WHERE ${whereClause}
        ORDER BY p.created_at DESC
        LIMIT ? OFFSET ?`,
        [...params, limit, offset]
    );

    const [[{ total }]] = await db.query(
        `SELECT COUNT(*) AS total FROM products p WHERE ${whereClause}`,
        params
    );

    return { rows, total };
};

// Bulk activate/deactivate for a seller's own products . The
// seller_id condition is what keeps this ownership-scoped - a seller
// can never flip a product that isn't theirs by passing someone else's
// id, since it's just silently excluded from the UPDATE rather than
// erroring per-id.
exports.setActiveBulkBySeller = async (sellerId, ids, isActive) => {
    if (!ids.length) return;
    // Phase 6, item 5: deactivating clears the sponsored flag too.
    await db.query(
        "UPDATE products SET is_active = ?, is_sponsored = IF(?, is_sponsored, 0) WHERE seller_id = ? AND id IN (?)",
        [isActive, isActive ? 1 : 0, sellerId, ids]
    );
};

// (UI/UX remediation) - bulk price adjustment. Applies to the
// base `price` column only (discount_price is left alone - a seller
// managing markdowns separately from a base-price update is the more
// common intent, and silently scaling an active discount alongside the
// base price could produce a discount that no longer makes sense).
// GREATEST(0.01, ...) guards against a large percentage decrease or
// flat subtraction producing a zero or negative price - same kind of
// floor other price-touching code in this codebase already applies.
exports.adjustPriceBulkBySeller = async (sellerId, ids, adjustType, adjustValue) => {
    if (!ids.length) return;
    const expression = adjustType === "percent"
        ? "GREATEST(0.01, price * (1 + ? / 100))"
        : "GREATEST(0.01, price + ?)";
    await db.query(
        `UPDATE products SET price = ${expression} WHERE seller_id = ? AND id IN (?)`,
        [adjustValue, sellerId, ids]
    );
};

// Distinct departments (categories) a seller currently has at least one
// active, published product in - used by the Featured Stores
// campaign form (featuredStore module) so a seller can only pay to be
// featured in a department where their store actually has something to
// show, same reasoning sponsorship.service.js#createCampaign uses to
// restrict which of a seller's own products can be sponsored.
exports.findActiveCategoriesBySeller = async (sellerId) => {
    const [rows] = await db.query(
        `SELECT DISTINCT c.id, c.name, c.slug
        FROM products p
        JOIN categories c ON c.id = p.category_id
        WHERE p.seller_id = ? AND p.is_active = 1 AND c.is_active = 1
        ORDER BY c.name ASC`,
        [sellerId]
    );
    return rows;
};

exports.update = async (productId, data) => {
    const fields = [];
    const params = [];

    const allowed = [
        "name", "description", "price", "discount_price",
        "brand", "product_condition", "category_id",
        "is_preorder", "preorder_lead_time_days"
    ];
    // "stock" is deliberately NOT here (Phase 6): a published product's stock only
    // changes through stock.ledger so every change is locked, relative and logged.

    for (const key of allowed) {
        if (data[key] !== undefined) {
            fields.push(`${key} = ?`);
            params.push(data[key]);
        }
    }

    if (fields.length === 0) return;

    params.push(productId);

    await db.query(
        `UPDATE products SET ${fields.join(", ")} WHERE id = ?`,
        params
    );
};

exports.setActive = async (productId, isActive) => {
    // Deactivating a product also clears its sponsored flag (Phase 6, item 5),
    // so a hidden product cannot keep a sponsored placement.
    await db.query(
        "UPDATE products SET is_active = ?, is_sponsored = IF(?, is_sponsored, 0) WHERE id = ?",
        [isActive, isActive ? 1 : 0, productId]
    );
};

// Shared setter reused by both the admin manual toggle (admin.repository.js)
// and the seller-paid sponsorship campaign system (sponsorship module,
// Phase 8A) - both ultimately just flip this same display flag added in
// migration 041. Accepts an optional `executor` so sponsorship.service.js
// can flip it inside the same transaction as the wallet debit/campaign
// insert.
exports.setSponsored = async (productId, isSponsored, executor = db) => {
    await executor.query("UPDATE products SET is_sponsored = ? WHERE id = ?", [isSponsored, productId]);
};

// Drafts (Phase 13a). Only these fields can be written through the draft
// path - the shared update() above has its own whitelist and must not be
// widened to accept is_active / is_draft from request bodies.
const DRAFT_WRITABLE = [
    "name", "slug", "description", "price", "discount_price", "stock", "brand",
    "product_condition", "category_id", "is_preorder", "preorder_lead_time_days"
];

const buildDraftSet = (fields) => {
    const sets = [];
    const params = [];
    for (const key of DRAFT_WRITABLE) {
        if (fields[key] !== undefined) {
            sets.push(`${key} = ?`);
            params.push(fields[key]);
        }
    }
    return { sets, params };
};

exports.createDraft = async ({ seller_id, category_id, name, slug }) => {
    const [result] = await db.query(
        `INSERT INTO products (seller_id, category_id, name, slug, price, stock, is_active, is_draft)
         VALUES (?, ?, ?, ?, 0, 0, FALSE, TRUE)`,
        [seller_id, category_id ?? null, name, slug]
    );
    return result.insertId;
};

// Only touches rows that are still drafts, so a stale autosave cannot
// overwrite a product that has since been published.
exports.updateDraftFields = async (productId, fields) => {
    const { sets, params } = buildDraftSet(fields);
    if (sets.length === 0) return;
    await db.query(
        `UPDATE products SET ${sets.join(", ")} WHERE id = ? AND is_draft = TRUE`,
        [...params, productId]
    );
};

// Returns false when the row was no longer a draft (double-submit or a
// second tab publishing first), so the caller can report it instead of
// publishing twice.
exports.publishDraft = async (productId, fields) => {
    const { sets, params } = buildDraftSet(fields);
    sets.push("is_active = TRUE", "is_draft = FALSE");
    const [result] = await db.query(
        `UPDATE products SET ${sets.join(", ")} WHERE id = ? AND is_draft = TRUE`,
        [...params, productId]
    );
    return result.affectedRows > 0;
};
