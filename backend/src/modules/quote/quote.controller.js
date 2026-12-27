const publicMessage = require("../../utils/publicMessage");
const quoteService = require("./quote.service");

const handle = (status, action) => async (req, res) => {
    try {
        return res.status(status).json({ success: true, data: await action(req) });
    } catch (error) {
        return res.status(error.statusCode || 400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.listForConversation = handle(200, (req) =>
    quoteService.listForConversation(Number(req.params.conversationId), req.user.id));

exports.createQuote = handle(201, (req) =>
    quoteService.createQuote(req.user.id, Number(req.params.conversationId), req.body));

exports.accept = handle(200, (req) => quoteService.accept(req.user.id, Number(req.params.id)));

exports.decline = handle(200, (req) => quoteService.decline(req.user.id, Number(req.params.id)));

exports.withdraw = handle(200, (req) => quoteService.withdraw(req.user.id, Number(req.params.id)));
