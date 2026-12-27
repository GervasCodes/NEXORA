const publicMessage = require("../../utils/publicMessage");
const service = require("./paymentNumber.service");

// Turns an owned paymentNumberId into req.body.phone before validation runs.
module.exports = async (req, res, next) => {
    if (!req.body?.paymentNumberId) return next();
    try {
        req.body.phone = await service.resolve(req.user.id, { paymentNumberId: req.body.paymentNumberId });
        return next();
    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};
