const express = require("express");
const router = express.Router();
const { body, param } = require("express-validator");

const authMiddleware = require("../../middleware/auth.middleware");
const authorize = require("../../middleware/authorize.middleware");
const requireApprovedSeller = require("../../middleware/requireApprovedSeller.middleware");
const requireServiceProvider = require("../../middleware/requireServiceProvider.middleware");
const validationMiddleware = require("../../middleware/validation.middleware");
const uploadPortfolio = require("../../middleware/uploadPortfolio.middleware");
const portfolioController = require("./portfolio.controller");

const providerOnly = [authMiddleware, authorize("seller"), requireApprovedSeller, requireServiceProvider];

// Public
router.get(
    "/seller/:sellerId",
    param("sellerId").isInt({ min: 1 }).withMessage("Invalid seller"),
    validationMiddleware,
    portfolioController.getSellerPortfolio
);

router.get("/mine", providerOnly, portfolioController.getMine);

router.post(
    "/",
    providerOnly,
    uploadPortfolio.single("file"),
    body("title").isString().trim().isLength({ min: 2, max: 120 }).withMessage("Give the work a title (2 to 120 characters)"),
    body("description").optional().isString().isLength({ max: 1000 }).withMessage("Description is too long"),
    body("link_url").optional().isString().isLength({ max: 500 }).withMessage("Link is too long"),
    validationMiddleware,
    portfolioController.addItem
);

router.delete(
    "/:id",
    providerOnly,
    param("id").isInt({ min: 1 }).withMessage("Invalid item"),
    validationMiddleware,
    portfolioController.removeItem
);

module.exports = router;
