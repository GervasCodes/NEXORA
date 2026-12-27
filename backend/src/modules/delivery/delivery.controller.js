const publicMessage = require("../../utils/publicMessage");
const deliveryService = require("./delivery.service");

exports.getAvailableForPickup = async (req, res) => {
    try {
        const orders = await deliveryService.getAvailableForPickup();

        return res.json({
            success: true,
            data: orders
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.claimDelivery = async (req, res) => {
    try {
        const result = await deliveryService.claimDelivery(
            req.params.orderId,
            req.user.id
        );

        return res.status(201).json({
            success: true,
            message: "Delivery claimed",
            data: result
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.getMyDeliveries = async (req, res) => {
    try {
        const deliveries = await deliveryService.getMyDeliveries(req.user.id);

        return res.json({
            success: true,
            data: deliveries
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.getDelivery = async (req, res) => {
    try {
        const delivery = await deliveryService.getDelivery(
            req.params.orderId,
            req.user.id
        );

        return res.json({
            success: true,
            data: delivery
        });

    } catch (error) {
        return res.status(404).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

// Fallback for clients not using the socket for this (e.g. first load,
// or a client-side check before opening the socket connection).
exports.setOnlineStatus = async (req, res) => {
    try {
        const { isOnline } = req.body;
        await deliveryService.setAgentOnline(req.user.id, !!isOnline);

        return res.json({ success: true, message: `Marked ${isOnline ? "online" : "offline"}` });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// Lets the frontend hydrate its shift toggle from the persisted value -
// called on mount/reconnect by useAgentShift.js so a page refresh (or
// returning after login/logout) shows the agent's real current shift
// status instead of resetting the toggle to "off".
exports.getOnlineStatus = async (req, res) => {
    try {
        const status = await deliveryService.getAgentOnlineStatus(req.user.id);

        return res.json({ success: true, data: status });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.rateDelivery = async (req, res) => {
    try {
        const { rating, comment } = req.body;

        const result = await deliveryService.rateDelivery(
            req.params.orderId,
            req.user.id,
            rating,
            comment
        );

        return res.status(201).json({
            success: true,
            message: "Thanks for rating your delivery agent",
            data: result
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.getMyRatingSummary = async (req, res) => {
    try {
        const summary = await deliveryService.getMyRatingSummary(req.user.id);

        return res.json({
            success: true,
            data: summary
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.updateDeliveryStatus = async (req, res) => {
    try {
        const { status, notes, handover_code, delivery_lat, delivery_lng } = req.body;

        await deliveryService.updateDeliveryStatus(
            req.params.orderId,
            req.user.id,
            status,
            notes,
            // Delivery proof (Phase 5) - only meaningful (and only ever
            // sent by the app) when status === "delivered"; harmless
            // undefined otherwise.
            {
                handoverCode: handover_code,
                deliveryLat: delivery_lat ? Number(delivery_lat) : null,
                deliveryLng: delivery_lng ? Number(delivery_lng) : null,
                dropoffPhotoFile: req.file || null
            }
        );

        return res.json({
            success: true,
            message: "Delivery status updated"
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

// Pickup confirmation photo (Phase 5, P1).
exports.confirmPickupPhoto = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: "A photo is required" });
        }
        await deliveryService.confirmPickupPhoto(req.params.orderId, req.user.id, req.file);
        return res.json({ success: true, message: "Pickup photo recorded" });
    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};
