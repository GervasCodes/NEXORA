const publicMessage = require("../../utils/publicMessage");
const portfolioService = require("./portfolio.service");

const fail = (res, error) => res.status(400).json({ success: false, message: publicMessage(res, error) });

exports.getSellerPortfolio = async (req, res) => {
    try {
        return res.json({ success: true, data: await portfolioService.getPublic(Number(req.params.sellerId)) });
    } catch (error) {
        return fail(res, error);
    }
};

exports.getMine = async (req, res) => {
    try {
        return res.json({ success: true, data: await portfolioService.getMine(req.user.id) });
    } catch (error) {
        return fail(res, error);
    }
};

exports.addItem = async (req, res) => {
    try {
        const item = await portfolioService.addItem(req.user.id, req.body, req.file);
        return res.status(201).json({ success: true, data: item });
    } catch (error) {
        return fail(res, error);
    }
};

exports.removeItem = async (req, res) => {
    try {
        await portfolioService.removeItem(req.user.id, Number(req.params.id));
        return res.json({ success: true, message: "Removed from your portfolio" });
    } catch (error) {
        return fail(res, error);
    }
};
