const publicMessage = require("../../utils/publicMessage");
const chatService = require("./chat.service");

exports.startConversation = async (req, res) => {
    try {
        const { other_user_id, product_id, order_id, role } = req.body;

        if (req.user.role !== "buyer") {
            return res.status(403).json({
                success: false,
                message: "Only buyers can start these conversations"
            });
        }

        if (!["seller", "delivery_agent"].includes(role)) {
            return res.status(400).json({
                success: false,
                message: "role must be 'seller' or 'delivery_agent'"
            });
        }

        const contextId = role === "delivery_agent" ? order_id : product_id;

        // A delivery chat must be about an order this buyer placed and that provider is assigned to.
        const conversation = role === "delivery_agent"
            ? await chatService.startOrderConversation(req.user.id, Number(order_id), role, Number(other_user_id))
            : await chatService.startConversation(req.user.id, Number(other_user_id), role, contextId);

        return res.status(201).json({
            success: true,
            data: conversation
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

// POST /chat/conversations/order { order_id, with: "buyer"|"seller"|"delivery_agent", other_user_id? }
exports.startOrderConversation = async (req, res) => {
    try {
        const conversation = await chatService.startOrderConversation(
            req.user.id,
            Number(req.body.order_id),
            req.body.with,
            req.body.other_user_id ? Number(req.body.other_user_id) : null
        );
        return res.status(201).json({ success: true, data: conversation });
    } catch (error) {
        return res.status(error.statusCode || 400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.getMyConversations = async (req, res) => {
    try {
        const archived = req.query.archived === "true";
        const conversations = await chatService.getMyConversations(req.user.id, { archived });

        return res.json({
            success: true,
            data: conversations
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.getUnreadCount = async (req, res) => {
    try {
        const unread = await chatService.getUnreadCount(req.user.id);

        return res.json({
            success: true,
            data: { unread }
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.getMessages = async (req, res) => {
    try {
        const messages = await chatService.getMessages(req.params.id, req.user.id);

        return res.json({
            success: true,
            data: messages
        });

    } catch (error) {
        return res.status(404).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.sendMessage = async (req, res) => {
    try {
        const saved = await chatService.sendMessage(
            req.params.id,
            req.user.id,
            req.body.message,
            undefined,
            req.body.reply_to_id
        );

        return res.status(201).json({
            success: true,
            data: saved
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.sendAttachment = async (req, res) => {
    try {
        const saved = await chatService.sendAttachment(
            req.params.id,
            req.user.id,
            req.file,
            req.body.message,
            req.body.reply_to_id
        );

        return res.status(201).json({
            success: true,
            data: saved
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.reactToMessage = async (req, res) => {
    try {
        const result = await chatService.reactToMessage(
            req.params.id,
            req.params.messageId,
            req.user.id,
            req.body.emoji
        );

        return res.status(201).json({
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

exports.removeReaction = async (req, res) => {
    try {
        const result = await chatService.removeReaction(
            req.params.id,
            req.params.messageId,
            req.user.id,
            decodeURIComponent(req.params.emoji)
        );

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

exports.searchMessages = async (req, res) => {
    try {
        const results = await chatService.searchMessages(req.params.id, req.user.id, req.query.q);

        return res.json({
            success: true,
            data: results
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.markAsRead = async (req, res) => {
    try {
        await chatService.markAsRead(req.params.id, req.user.id);

        return res.json({
            success: true,
            message: "Messages marked as read"
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.deleteMessage = async (req, res) => {
    try {
        const result = await chatService.deleteMessage(req.params.id, req.params.messageId, req.user.id);

        return res.json({
            success: true,
            message: "Message deleted",
            data: result
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.clearConversation = async (req, res) => {
    try {
        await chatService.clearConversation(req.params.id, req.user.id);

        return res.json({
            success: true,
            message: "Conversation cleared"
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

exports.deleteConversation = async (req, res) => {
    try {
        await chatService.deleteConversation(req.params.id, req.user.id);

        return res.json({
            success: true,
            message: "Conversation deleted"
        });

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: publicMessage(res, error)
        });
    }
};

// Mute / archive (Phase 8, UI/UX remediation).
exports.muteConversation = async (req, res) => {
    try {
        await chatService.muteConversation(req.params.id, req.user.id);
        return res.json({ success: true, message: "Muted." });
    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.unmuteConversation = async (req, res) => {
    try {
        await chatService.unmuteConversation(req.params.id, req.user.id);
        return res.json({ success: true, message: "Unmuted." });
    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.archiveConversation = async (req, res) => {
    try {
        await chatService.archiveConversation(req.params.id, req.user.id);
        return res.json({ success: true, message: "Archived." });
    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.unarchiveConversation = async (req, res) => {
    try {
        await chatService.unarchiveConversation(req.params.id, req.user.id);
        return res.json({ success: true, message: "Unarchived." });
    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// Cross-conversation search (Phase 8, UI/UX remediation).
exports.searchAllConversations = async (req, res) => {
    try {
        const results = await chatService.searchAllConversations(req.user.id, req.query.q);
        return res.json({ success: true, data: results });
    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};
