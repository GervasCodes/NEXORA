const publicMessage = require("../../utils/publicMessage");
const sellerService = require("./seller.service");
const { validationResult } = require("express-validator");


// Create Seller Profile
exports.createSellerProfile = async (req, res) => {
    const errors = validationResult(req);

    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            errors: errors.array()
        });
    }

    try {
        const result = await sellerService.createSellerProfile(
            req.user.id,
            req.body
        );

        return res.status(201).json({
            success: true,
            message: "Seller profile created successfully.",
            data: result
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

// Get Seller Profile
exports.getSellerProfile = async (req, res) => {
    try {
        const seller = await sellerService.getSellerProfile(req.user.id);

        return res.status(200).json({
            success: true,
            data: seller
        });

    } catch (error) {
        return res.status(404).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

// Update Seller Profile
exports.updateSellerProfile = async (req, res) => {
    try {
        const seller = await sellerService.updateSellerProfile(
            req.user.id,
            req.body
        );

        return res.status(200).json({
            success: true,
            message: "Seller profile updated successfully.",
            data: seller
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.uploadStoreLogo = async (req, res) => {
    try {
        const logoUrl = await sellerService.uploadStoreLogo(
            req.user.id,
            req.file
        );

        res.json({
            success: true,
            message: "Logo uploaded successfully",
            data: { logoUrl }
        });

    } catch (error) {
        res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.uploadStoreBanner = async (req, res) => {
    try {
        const bannerUrl = await sellerService.uploadStoreBanner(
            req.user.id,
            req.file
        );

        return res.json({
            success: true,
            message: "Banner uploaded successfully",
            data: { bannerUrl }
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};
exports.uploadPromoVideo = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: "A video file is required"
            });
        }

        const promoVideoUrl = await sellerService.uploadPromoVideo(
            req.user.id,
            req.file
        );

        return res.json({
            success: true,
            message: "Promo video uploaded successfully",
            data: { promoVideoUrl }
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.deletePromoVideo = async (req, res) => {
    try {
        await sellerService.deletePromoVideo(req.user.id);

        return res.json({
            success: true,
            message: "Promo video removed"
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.getDeliveryRoster = async (req, res) => {
    try {
        const roster = await sellerService.getRoster(req.user.id);

        return res.json({
            success: true,
            data: roster
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.addDeliveryAgent = async (req, res) => {
    try {
        const agent = await sellerService.addAgentToRoster(req.user.id, req.body.email);

        return res.status(201).json({
            success: true,
            message: "Delivery agent added to your roster",
            data: agent
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.removeDeliveryAgent = async (req, res) => {
    try {
        await sellerService.removeAgentFromRoster(req.user.id, req.params.agentId);

        return res.json({
            success: true,
            message: "Delivery agent removed from your roster"
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

// --- Seller collections  ---

exports.getCollections = async (req, res) => {
    try {
        const collections = await sellerService.getCollections(req.user.id);

        return res.json({
            success: true,
            data: collections
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.createCollection = async (req, res) => {
    try {
        const collection = await sellerService.createCollection(req.user.id, req.body.name);

        return res.status(201).json({
            success: true,
            message: "Collection created",
            data: collection
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.deleteCollection = async (req, res) => {
    try {
        await sellerService.deleteCollection(req.user.id, req.params.id);

        return res.json({
            success: true,
            message: "Collection deleted"
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.getCollectionProducts = async (req, res) => {
    try {
        const products = await sellerService.getCollectionProducts(req.user.id, req.params.id);

        return res.json({
            success: true,
            data: products
        });

    } catch (error) {
        return res.status(404).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.addProductToCollection = async (req, res) => {
    try {
        await sellerService.addProductToCollection(req.user.id, req.params.id, req.body.product_id);

        return res.status(201).json({
            success: true,
            message: "Product added to collection"
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.removeProductFromCollection = async (req, res) => {
    try {
        await sellerService.removeProductFromCollection(req.user.id, req.params.id, req.params.productId);

        return res.json({
            success: true,
            message: "Product removed from collection"
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.getAnalytics = async (req, res) => {
    try {
        const analytics = await sellerService.getAnalytics(req.user.id);

        return res.json({
            success: true,
            data: analytics
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

// (Advanced Analytics) - period comparison + top customers.
// (Analytics Visualization) - optional ?start=&end= custom
// range, same validation shape as admin.controller.js's equivalent
// endpoint (see that file for the full reasoning).
exports.getAdvancedAnalytics = async (req, res) => {
    try {
        const { start, end } = req.query;
        let customRange = null;
        if (start || end) {
            const startDate = new Date(start);
            const endDate = new Date(end);
            if (!start || !end || isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
                return res.status(400).json({ success: false, message: "start and end must both be valid dates" });
            }
            if (endDate <= startDate) {
                return res.status(400).json({ success: false, message: "end must be after start" });
            }
            customRange = { start: startDate, end: endDate };
        }

        const data = await sellerService.getAdvancedAnalytics(req.user.id, customRange);

        return res.json({ success: true, data });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// ?type=customers for the top-customers CSV, anything else (default)
// exports top products.
exports.exportAnalyticsCsv = async (req, res) => {
    try {
        const type = req.query.type === "customers" ? "customers" : "products";
        const csv = await sellerService.exportAnalyticsCsv(req.user.id, type);

        res.setHeader("Content-Type", "text/csv");
        res.setHeader("Content-Disposition", `attachment; filename="nexora-seller-${type}.csv"`);
        return res.status(200).send(csv);

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.setMerchantType = async (req, res) => {
    try {
        const result = await sellerService.setMerchantType(req.user.id, req.body.merchant_type);

        return res.json({
            success: true,
            message: "Merchant type updated",
            data: result
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.getOverview = async (req, res) => {
    try {
        const overview = await sellerService.getOverview(req.user.id, {
            from: req.query.from,
            to: req.query.to
        });

        return res.json({ success: true, data: overview });
    } catch (error) {
        return res.status(error.status || 400).json({ success: false, message: publicMessage(res, error) });
    }
};
