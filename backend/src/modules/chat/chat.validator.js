const { body, param, query } = require("express-validator");

exports.startConversationValidation = [
    body("other_user_id")
        .notEmpty()
        .withMessage("other_user_id is required")
        .isInt({ gt: 0 })
        .withMessage("Invalid user"),

    body("role")
        .isIn(["seller", "delivery_agent"])
        .withMessage("role must be 'seller' or 'delivery_agent'"),

    body("product_id")
        .optional()
        .isInt({ gt: 0 })
        .withMessage("Invalid product"),

    body("order_id")
        .optional()
        .isInt({ gt: 0 })
        .withMessage("Invalid order")
];

exports.startOrderConversationValidation = [
    body("order_id").isInt({ gt: 0 }).withMessage("Invalid order"),
    body("with").isIn(["buyer", "seller", "delivery_agent"]).withMessage("Invalid chat partner"),
    body("other_user_id").optional({ nullable: true }).isInt({ gt: 0 }).withMessage("Invalid user")
];

exports.conversationIdValidation = [
    param("id").isInt({ gt: 0 }).withMessage("Invalid conversation")
];

exports.messageIdValidation = [
    param("id").isInt({ gt: 0 }).withMessage("Invalid conversation"),
    param("messageId").isInt({ gt: 0 }).withMessage("Invalid message")
];

exports.sendMessageValidation = [
    param("id").isInt({ gt: 0 }).withMessage("Invalid conversation"),

    body("message")
        .notEmpty()
        .withMessage("Message cannot be empty")
        .isLength({ max: 2000 })
        .withMessage("Message is too long"),

    body("reply_to_id")
        .optional({ nullable: true })
        .isInt({ gt: 0 })
        .withMessage("Invalid reply target")
];

exports.sendAttachmentValidation = [
    param("id").isInt({ gt: 0 }).withMessage("Invalid conversation"),

    body("message")
        .optional()
        .isLength({ max: 2000 })
        .withMessage("Caption is too long"),

    body("reply_to_id")
        .optional({ nullable: true })
        .isInt({ gt: 0 })
        .withMessage("Invalid reply target")
];

exports.reactionValidation = [
    param("id").isInt({ gt: 0 }).withMessage("Invalid conversation"),
    param("messageId").isInt({ gt: 0 }).withMessage("Invalid message"),

    body("emoji")
        .notEmpty()
        .withMessage("emoji is required")
        .isLength({ max: 8 })
        .withMessage("Invalid reaction")
];

exports.removeReactionValidation = [
    param("id").isInt({ gt: 0 }).withMessage("Invalid conversation"),
    param("messageId").isInt({ gt: 0 }).withMessage("Invalid message"),
    param("emoji").notEmpty().withMessage("emoji is required")
];

exports.searchValidation = [
    param("id").isInt({ gt: 0 }).withMessage("Invalid conversation"),

    query("q")
        .notEmpty()
        .withMessage("Search query is required")
        .isLength({ min: 1, max: 200 })
        .withMessage("Invalid search query")
];

// (UI/UX remediation) - cross-conversation search has no
// conversation id in its path (unlike searchValidation above), only
// the query string.
exports.searchAllValidation = [
    query("q")
        .notEmpty()
        .withMessage("Search query is required")
        .isLength({ min: 1, max: 200 })
        .withMessage("Invalid search query")
];
