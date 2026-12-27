const publicMessage = require("../../utils/publicMessage");
const reviewService = require("./review.service");

exports.createReview = async (req, res) => {
    try {
        const { product_id, rating, comment } = req.body;

        const result = await reviewService.createReview(
            req.user.id,
            product_id,
            rating,
            comment
        );

        return res.status(201).json({
            success: true,
            message: "Review submitted",
            data: result
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

// (Customer Experience) - booking-review counterpart of
// createReview.
exports.createBookingReview = async (req, res) => {
    try {
        const { rating, comment } = req.body;

        const result = await reviewService.createBookingReview(
            req.user.id,
            req.params.bookingId,
            rating,
            comment
        );

        return res.status(201).json({
            success: true,
            message: "Review submitted",
            data: result
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.updateReview = async (req, res) => {
    try {
        const { rating, comment } = req.body;

        await reviewService.updateReview(
            req.params.id,
            req.user.id,
            rating,
            comment
        );

        return res.json({
            success: true,
            message: "Review updated"
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.deleteReview = async (req, res) => {
    try {
        await reviewService.deleteReview(req.params.id, req.user.id);

        return res.json({
            success: true,
            message: "Review deleted"
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.getProductReviews = async (req, res) => {
    try {
        const result = await reviewService.getProductReviews(req.params.productId, req.query.sort);

        return res.json({
            success: true,
            data: result
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

// public, same as getProductReviews (anyone can read a
// service's reviews).
exports.getServiceReviews = async (req, res) => {
    try {
        const result = await reviewService.getServiceReviews(req.params.serviceId, req.query.sort);

        return res.json({
            success: true,
            data: result
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

// public, paginated provider-level sibling of
// getServiceReviews, same "?page=" convention as getStoreReviews below.
exports.getProviderReviews = async (req, res) => {
    try {
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const result = await reviewService.getProviderReviews(req.params.providerId, page, req.query.sort);

        return res.json({
            success: true,
            data: result
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

// public, same as getProductReviews (anyone can read a store's
// reviews). `page` is an optional query param, same "?page=" convention
// GET /products already uses; anything not a positive integer falls back
// to page 1 rather than erroring, since a malformed page number here
// shouldn't 400 a store page that's otherwise loading fine.
exports.getStoreReviews = async (req, res) => {
    try {
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const result = await reviewService.getStoreReviews(req.params.sellerId, page, req.query.sort);

        return res.json({
            success: true,
            data: result
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

// buyer attaches a photo to their own review, same
// req.file-required shape as product.controller.js's
// uploadProductImage/uploadProductVideo.
exports.uploadReviewPhoto = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: "A photo file is required"
            });
        }

        const result = await reviewService.addReviewPhoto(
            req.user.id,
            req.params.id,
            req.file
        );

        return res.status(201).json({
            success: true,
            message: "Photo uploaded",
            data: result
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

// seller reply to a review on one of their products.
exports.replyToReview = async (req, res) => {
    try {
        await reviewService.replyToReview(req.user.id, req.params.id, req.body.reply);

        return res.json({
            success: true,
            message: "Reply posted"
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};
