const publicMessage = require("../../utils/publicMessage");
const conversations = require("./conversation.service");
const logger = require("../../utils/logger");
const jwt = require("jsonwebtoken");
const aiService = require("./ai.service");

// Chat/search/recommendations personalize if the caller happens to be
// signed in but don't require it - same reasoning and same permissive-
// decode shape as recommendation.controller.js#getOptionalBuyerId.
const getOptionalAuth = (req) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) return { userId: null, role: null };

    try {
        const decoded = jwt.verify(authHeader.split(" ")[1], process.env.JWT_SECRET);
        return { userId: decoded.id || null, role: decoded.role || null };
    } catch {
        return { userId: null, role: null };
    }
};

const getOptionalUserId = (req) => getOptionalAuth(req).userId;

exports.chat = async (req, res) => {
    try {
        const { userId, role } = getOptionalAuth(req);
        const { message, language, priorReply } = req.body;
        let history = req.body.history;
        let conversationId = null;
        let firstName = null;
        // Saving chats must never stop the assistant from answering.
        if (userId) {
            try {
                if (req.body.useName !== false) firstName = await conversations.firstName(userId);
                const found = req.body.conversationId && await conversations.owned(userId, req.body.conversationId);
                if (found) {
                    conversationId = found.id;
                    history = await conversations.history(found.id);
                }
            } catch (error) {
                logger.warn({ err: error }, "ai conversation load failed");
            }
        }
        try {
            const catalog = await require("./catalogContext")(message);
            if (catalog) history = [...(Array.isArray(history) ? history.slice(-11) : []), { role: "user", content: catalog }];
        } catch (error) {
            logger.warn({ err: error }, "ai catalog lookup failed");
        }
        const result = await aiService.chat({ userId, role, language, message: conversations.redact(message), history, priorReply, firstName });
        if (userId && result.reply) {
            try {
                if (!priorReply) conversationId = await conversations.save(userId, conversationId, message, result.reply);
                else if (conversationId) await conversations.extendLast(conversationId, result.reply);
                if (conversationId) result.conversationId = conversationId;
            } catch (error) {
                logger.warn({ err: error }, "ai conversation save failed");
            }
        }
        res.json({ success: true, data: result });
    } catch (error) {
        // A genuinely broken request path shouldn't happen here (the
        // service itself never throws for "AI unavailable" - only a
        // real bug would reach this branch), but this still must not
        // leave the buyer with nothing to look at.
        res.status(500).json({ success: false, message: "Nexora Assistant is temporarily unavailable." });
    }
};

exports.parseSearch = async (req, res) => {
    try {
        const userId = getOptionalUserId(req);
        const result = await aiService.parseSearchQuery({ userId, text: req.body.text });
        res.json({ success: true, data: result });
    } catch (error) {
        res.status(500).json({ success: false, message: "Nexora Assistant is temporarily unavailable." });
    }
};

exports.explainRecommendations = async (req, res) => {
    try {
        const userId = getOptionalUserId(req);
        // A route param of "for-me" means the buyer's personal feed;
        // anything else is treated as a product slug for "related to
        // this product" - matches the two recommendationService entry
        // points (getForBuyer / getRelatedToProduct).
        const forProductSlug = req.params.context === "for-me" ? null : req.params.context;
        const result = await aiService.explainRecommendations({ userId, forProductSlug });
        res.json({ success: true, data: result });
    } catch (error) {
        res.status(500).json({ success: false, message: "Nexora Assistant is temporarily unavailable." });
    }
};

exports.explainOrderStatus = async (req, res) => {
    try {
        // req.user is required here (route is behind authMiddleware +
        // authorize("buyer")) - order.service.js#getOrderDetail is what
        // actually enforces this buyer owns the order, same as
        // order.controller.js#getOrderDetail. That function throws a
        // plain "Order not found" Error (no missing/wrong order id ever
        // reaches a provider call) - order.controller.js's own
        // getOrderDetail treats any error from it as a 404, so this
        // does the same rather than masking a bad id as a generic
        // "AI unavailable" 500.
        const result = await aiService.explainOrderStatus({ userId: req.user.id, orderId: req.params.id });
        res.json({ success: true, data: result });
    } catch (error) {
        res.status(404).json({ success: false, message: publicMessage(res, error) });
    }
};

// public/optional-auth like chat/search/recommendations above -
// a product page is public, so this personalizes for a signed-in buyer
// but doesn't require one. product.service.js#getProductBySlug throws a
// plain "Product not found" for a bad slug, same 404-passthrough as
// explainOrderStatus above.
exports.explainProductForBuyer = async (req, res) => {
    try {
        const userId = getOptionalUserId(req);
        const result = await aiService.explainProductForBuyer({ userId, slug: req.params.slug });
        res.json({ success: true, data: result });
    } catch (error) {
        res.status(404).json({ success: false, message: publicMessage(res, error) });
    }
};

// Booking detail is buyer/provider-specific data (like an order), so
// this requires a real signed-in user - booking.service.js#getBookingById
// enforces the caller is that booking's customer or provider and throws
// a plain "Booking not found" otherwise, same 404-passthrough pattern.
exports.explainBookingForBuyer = async (req, res) => {
    try {
        const result = await aiService.explainBookingForBuyer({ userId: req.user.id, bookingId: req.params.id });
        res.json({ success: true, data: result });
    } catch (error) {
        res.status(404).json({ success: false, message: publicMessage(res, error) });
    }
};

// --- seller/provider AI (draft-generation, no auto-execute) ---
// Every route these sit behind requires auth (see ai.routes.js) - none
// of these personalize for an anonymous caller the way B1's public
// endpoints do.

exports.generateListingDraft = async (req, res) => {
    try {
        const { type, name, category, keyFeatures } = req.body;
        const result = await aiService.generateListingDraft({ userId: req.user.id, type, name, category, keyFeatures });
        res.json({ success: true, data: result });
    } catch (error) {
        res.status(500).json({ success: false, message: "Nexora Assistant is temporarily unavailable." });
    }
};

exports.generateMarketingCopy = async (req, res) => {
    try {
        const { name, audience, tone, keyPoints } = req.body;
        const result = await aiService.generateMarketingCopy({ userId: req.user.id, name, audience, tone, keyPoints });
        res.json({ success: true, data: result });
    } catch (error) {
        res.status(500).json({ success: false, message: "Nexora Assistant is temporarily unavailable." });
    }
};

exports.summarizeSellerAnalytics = async (req, res) => {
    try {
        const result = await aiService.summarizeSellerAnalytics({ userId: req.user.id });
        res.json({ success: true, data: result });
    } catch (error) {
        res.status(500).json({ success: false, message: "Nexora Assistant is temporarily unavailable." });
    }
};

exports.suggestRestockAndPricing = async (req, res) => {
    try {
        const result = await aiService.suggestRestockAndPricing({ userId: req.user.id });
        res.json({ success: true, data: result });
    } catch (error) {
        res.status(500).json({ success: false, message: "Nexora Assistant is temporarily unavailable." });
    }
};

exports.suggestAvailability = async (req, res) => {
    try {
        const result = await aiService.suggestAvailability({ userId: req.user.id, serviceId: req.params.serviceId });
        res.json({ success: true, data: result });
    } catch (error) {
        // Mirrors availability.controller.js: a bad/unowned service id
        // is a 404, not a generic AI-unavailable 500.
        res.status(404).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.explainDeliveryRoute = async (req, res) => {
    try {
        const result = await aiService.explainDeliveryRoute({ userId: req.user.id });
        res.json({ success: true, data: result });
    } catch (error) {
        res.status(500).json({ success: false, message: "Nexora Assistant is temporarily unavailable." });
    }
};

// --- Admin AI Copilot (advisory only, never auto-acts) --------
// Every route these sit behind requires authMiddleware + authorize("admin")
// (see ai.routes.js) - none of these write to a dispute, fraud flag, or
// any other admin-managed record; the admin still acts through the same
// existing controls as before this phase.

exports.summarizeDispute = async (req, res) => {
    try {
        const result = await aiService.summarizeDispute({ userId: req.user.id, disputeId: req.params.id });
        res.json({ success: true, data: result });
    } catch (error) {
        // Mirrors dispute.controller.js#getDetail: a bad/missing dispute
        // id is a 400 with the real error message, not a generic
        // AI-unavailable 500.
        res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.explainFraudQueue = async (req, res) => {
    try {
        const result = await aiService.explainFraudQueue({ userId: req.user.id });
        res.json({ success: true, data: result });
    } catch (error) {
        res.status(500).json({ success: false, message: "Nexora Assistant is temporarily unavailable." });
    }
};

exports.explainForecast = async (req, res) => {
    try {
        const result = await aiService.explainForecast({ userId: req.user.id, vertical: req.query.vertical });
        res.json({ success: true, data: result });
    } catch (error) {
        res.status(500).json({ success: false, message: "Nexora Assistant is temporarily unavailable." });
    }
};

exports.explainPersonalizationHealth = async (req, res) => {
    try {
        const result = await aiService.explainPersonalizationHealth({ userId: req.user.id });
        res.json({ success: true, data: result });
    } catch (error) {
        res.status(500).json({ success: false, message: "Nexora Assistant is temporarily unavailable." });
    }
};

exports.suggestDisputeResolution = async (req, res) => {
    try {
        const result = await aiService.suggestDisputeResolution({ userId: req.user.id, disputeId: req.params.id });
        res.json({ success: true, data: result });
    } catch (error) {
        // Same reasoning as summarizeDispute above - a bad id or a
        // wrong-status dispute (already resolved/rejected/withdrawn)
        // returns its real message, not a generic 500.
        res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};
