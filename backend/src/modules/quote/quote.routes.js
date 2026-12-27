const express = require("express");
const router = express.Router();
const { body, param } = require("express-validator");

const authMiddleware = require("../../middleware/auth.middleware");
const authorize = require("../../middleware/authorize.middleware");
const requireApprovedSeller = require("../../middleware/requireApprovedSeller.middleware");
const requireServiceProvider = require("../../middleware/requireServiceProvider.middleware");
const validationMiddleware = require("../../middleware/validation.middleware");
const maintenanceCheck = require("../../middleware/maintenance.middleware");
const quoteController = require("./quote.controller");

router.use(authMiddleware);
router.use(maintenanceCheck("chat"));

const conversationId = param("conversationId").isInt({ min: 1 }).withMessage("Invalid conversation");
const quoteId = param("id").isInt({ min: 1 }).withMessage("Invalid quote");

router.get("/conversation/:conversationId", conversationId, validationMiddleware, quoteController.listForConversation);

router.post(
    "/conversation/:conversationId",
    authorize("seller"),
    requireApprovedSeller,
    requireServiceProvider,
    conversationId,
    body("service_id").isInt({ min: 1 }).withMessage("Choose a service"),
    body("title").isString().trim().isLength({ min: 3, max: 150 }).withMessage("Title must be 3 to 150 characters"),
    body("details").optional().isString().isLength({ max: 2000 }).withMessage("Details are too long"),
    body("price").isFloat({ min: 1000, max: 100000000 }).withMessage("Price must be between TZS 1,000 and TZS 100,000,000"),
    body("delivery_days").isInt({ min: 1, max: 180 }).withMessage("Delivery must be 1 to 180 days"),
    validationMiddleware,
    quoteController.createQuote
);

router.post("/:id/accept", authorize("buyer"), quoteId, validationMiddleware, quoteController.accept);
router.post("/:id/decline", authorize("buyer"), quoteId, validationMiddleware, quoteController.decline);
router.post("/:id/withdraw", authorize("seller"), quoteId, validationMiddleware, quoteController.withdraw);

module.exports = router;
