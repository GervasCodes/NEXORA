const { body, param, query } = require("express-validator");

// The message is capped to bound the token cost of one request. History is
// optional prior turns: it is trimmed here rather than rejected, because a
// long chat or a long assistant reply must not make every later message fail.
const MAX_HISTORY = 6;
const MAX_HISTORY_CHARS = 1500;

exports.chatValidation = [
    body("message")
        .trim()
        .notEmpty().withMessage("Message is required")
        .isLength({ max: 1000 }).withMessage("Message is too long"),
    body("language")
        .optional()
        .isIn(["en", "sw"]).withMessage("Language must be 'en' or 'sw'"),
    body("history")
        .optional()
        .isArray().withMessage("History must be an array")
        .bail()
        .customSanitizer((history) => history.slice(-MAX_HISTORY)),
    body("history.*.role")
        .isIn(["user", "assistant"]).withMessage("Each history message must have role 'user' or 'assistant'"),
    body("history.*.content")
        .trim()
        .notEmpty().withMessage("Each history message must have content")
        .bail()
        .customSanitizer((content) => String(content).slice(0, MAX_HISTORY_CHARS))
];

exports.searchParseValidation = [
    body("text")
        .trim()
        .notEmpty().withMessage("Search text is required")
        .isLength({ max: 300 }).withMessage("Search text is too long")
];

exports.recommendationContextValidation = [
    param("context").trim().notEmpty()
];

exports.orderIdValidation = [
    param("id").isInt({ min: 1 }).withMessage("Invalid order id")
];

// product/booking "ask about this" validators. Slug format
// mirrors product.routes.js's own param handling (no dedicated
// isSlug validator elsewhere in this codebase - a plain non-empty
// string is enough here since product.service.js#getProductBySlug
// itself is the authoritative "does this exist" check).
exports.productSlugValidation = [
    param("slug").trim().notEmpty().withMessage("Invalid product")
];

exports.bookingIdValidation = [
    param("id").isInt({ min: 1 }).withMessage("Invalid booking id")
];

// ---  validators --------------------------------------------------

exports.listingDraftValidation = [
    body("type").isIn(["product", "service"]).withMessage("type must be 'product' or 'service'"),
    body("name").trim().notEmpty().withMessage("Name is required").isLength({ max: 200 }),
    body("category").optional().trim().isLength({ max: 100 }),
    body("keyFeatures").optional().trim().isLength({ max: 500 })
];

exports.marketingCopyValidation = [
    body("name").trim().notEmpty().withMessage("Name is required").isLength({ max: 200 }),
    body("audience").optional().trim().isLength({ max: 200 }),
    body("tone").optional().trim().isLength({ max: 50 }),
    body("keyPoints").optional().trim().isLength({ max: 500 })
];

exports.serviceIdParamValidation = [
    param("serviceId").isInt({ min: 1 }).withMessage("Invalid service id")
];

// --- validators ---------------------------------------------------

exports.disputeIdParamValidation = [
    param("id").isInt({ min: 1 }).withMessage("Invalid dispute id")
];

// Matches admin.service.js#getAnalytics / getServicesAnalytics - the
// only two verticals a forecast exists for. Anything else (including
// omitted) defaults to "products" in ai.service.js#explainForecast.
exports.forecastVerticalValidation = [
    query("vertical").optional().isIn(["products", "services"]).withMessage("vertical must be 'products' or 'services'")
];
