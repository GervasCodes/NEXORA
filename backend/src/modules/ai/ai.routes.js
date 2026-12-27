const publicMessage = require("../../utils/publicMessage");
const express = require("express");
const router = express.Router();

const authMiddleware = require("../../middleware/auth.middleware");
const authorize = require("../../middleware/authorize.middleware");
const requireApprovedSeller = require("../../middleware/requireApprovedSeller.middleware");
const requireApprovedDeliveryAgent = require("../../middleware/requireApprovedDeliveryAgent.middleware");
const requireSubscriptionTier = require("../../middleware/requireSubscriptionTier.middleware");
const validationMiddleware = require("../../middleware/validation.middleware");
const { aiLimiter } = require("./ai.middleware");

const aiController = require("./ai.controller");
const {
    chatValidation,
    searchParseValidation,
    recommendationContextValidation,
    orderIdValidation,
    productSlugValidation,
    bookingIdValidation,
    listingDraftValidation,
    marketingCopyValidation,
    serviceIdParamValidation,
    disputeIdParamValidation,
    forecastVerticalValidation
} = require("./ai.validator");

// Public - personalizes automatically for a signed-in buyer, same shape
// as GET /recommendations/for-me. Rate-limited per user/IP either way.
const conversations = require("./conversation.service");
const handle = (fn) => async (req, res) => {
    try {
        res.json({ success: true, data: (await fn(req)) || null });
    } catch (error) {
        res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};
router.get("/conversations", authMiddleware, handle((req) => conversations.list(req.user.id)));
router.get("/conversations/:id", authMiddleware, handle((req) => conversations.get(req.user.id, req.params.id)));
router.patch("/conversations/:id", authMiddleware, handle((req) => conversations.rename(req.user.id, req.params.id, req.body.title)));
router.delete("/conversations/:id", authMiddleware, handle((req) => conversations.remove(req.user.id, req.params.id)));
router.delete("/conversations", authMiddleware, handle((req) => conversations.removeAll(req.user.id)));

router.post("/chat", aiLimiter, chatValidation, validationMiddleware, aiController.chat);

router.post("/search/parse", aiLimiter, searchParseValidation, validationMiddleware, aiController.parseSearch);

router.get(
    "/recommendations/:context/explain",
    aiLimiter,
    recommendationContextValidation,
    validationMiddleware,
    aiController.explainRecommendations
);

// Requires auth - this is the one B1 endpoint that reads real,
// buyer-specific order data, so it needs a real signed-in buyer rather
// than the optional-auth shape the other three use.
router.post(
    "/orders/:id/explain",
    authMiddleware,
    authorize("buyer"),
    aiLimiter,
    orderIdValidation,
    validationMiddleware,
    aiController.explainOrderStatus
);

// public/optional-auth, same shape as chat/search/recommendations
// above - a product page is public, so this personalizes for a signed-in
// buyer without requiring one.
router.post(
    "/products/:slug/explain",
    aiLimiter,
    productSlugValidation,
    validationMiddleware,
    aiController.explainProductForBuyer
);

// Requires auth (any role) - booking.service.js#getBookingById itself
// enforces the caller is that booking's customer or provider, same as
// BookingDetail.jsx's own page-level RequireAuth (not a role-specific
// gate, since either party can view/ask about a booking).
router.post(
    "/bookings/:id/explain",
    authMiddleware,
    aiLimiter,
    bookingIdValidation,
    validationMiddleware,
    aiController.explainBookingForBuyer
);

// --- seller/provider AI (draft-generation, no auto-execute) ---
// account-approval gates mirror the exact chains seller.routes.js /
// availability.routes.js already use for the equivalent non-AI
// endpoints - see requireApprovedSeller/requireSubscriptionTier's own
// comments for why analytics specifically needs the extra tier gate.

router.post(
    "/seller/listing-draft",
    authMiddleware,
    authorize("seller"),
    requireApprovedSeller,
    aiLimiter,
    listingDraftValidation,
    validationMiddleware,
    aiController.generateListingDraft
);

router.post(
    "/seller/marketing-copy",
    authMiddleware,
    authorize("seller"),
    requireApprovedSeller,
    aiLimiter,
    marketingCopyValidation,
    validationMiddleware,
    aiController.generateMarketingCopy
);

router.get(
    "/seller/analytics/summary",
    authMiddleware,
    authorize("seller"),
    requireApprovedSeller,
    requireSubscriptionTier,
    aiLimiter,
    aiController.summarizeSellerAnalytics
);

// (AI demand forecasting). Same auth/gating as the analytics
// summary right above it - a seller-facing advisory feature, same
// subscription-tier gate the rest of this seller AI surface uses.
router.get(
    "/seller/demand-forecast",
    authMiddleware,
    authorize("seller"),
    requireApprovedSeller,
    requireSubscriptionTier,
    aiLimiter,
    aiController.suggestRestockAndPricing
);

router.get(
    "/seller/services/:serviceId/availability-suggestion",
    authMiddleware,
    authorize("seller"),
    requireApprovedSeller,
    aiLimiter,
    serviceIdParamValidation,
    validationMiddleware,
    aiController.suggestAvailability
);

// --- delivery-agent assistant -----------------------------------

router.get(
    "/delivery/route",
    authMiddleware,
    authorize("delivery_agent"),
    requireApprovedDeliveryAgent,
    aiLimiter,
    aiController.explainDeliveryRoute
);

// --- Admin AI Copilot (advisory only, never auto-acts) --------
// Every route below requires a signed-in admin - no anonymous/optional-
// auth shape here, unlike B1's buyer-facing endpoints, since every one
// of these reads admin-only data (dispute detail, fraud queue, business
// metrics) or drafts an admin-only suggestion.

router.get(
    "/admin/disputes/:id/summary",
    authMiddleware,
    authorize("admin"),
    aiLimiter,
    disputeIdParamValidation,
    validationMiddleware,
    aiController.summarizeDispute
);

router.post(
    "/admin/disputes/:id/suggest-resolution",
    authMiddleware,
    authorize("admin"),
    aiLimiter,
    disputeIdParamValidation,
    validationMiddleware,
    aiController.suggestDisputeResolution
);

router.get(
    "/admin/fraud-flags/explain",
    authMiddleware,
    authorize("admin"),
    aiLimiter,
    aiController.explainFraudQueue
);

router.get(
    "/admin/analytics/forecast-explain",
    authMiddleware,
    authorize("admin"),
    aiLimiter,
    forecastVerticalValidation,
    validationMiddleware,
    aiController.explainForecast
);

router.get(
    "/admin/personalization/explain",
    authMiddleware,
    authorize("admin"),
    aiLimiter,
    aiController.explainPersonalizationHealth
);

module.exports = router;
