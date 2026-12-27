const quoteRepository = require("./quote.repository");
const serviceRepository = require("../service/service.repository");
const chatService = require("../chat/chat.service");
const logger = require("../../utils/logger").child({ module: "quote" });

const QUOTE_VALID_DAYS = 14;
const MAX_PENDING_PER_CHAT = 5;

const quoteError = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });

// Same shape as booking.service.js, so quote bookings look like every other booking.
const bookingReference = () =>
    `BKG-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;

const money = (value) => `TZS ${Number(value).toLocaleString("en-US")}`;

const dateInTanzania = (date) => date.toLocaleDateString("en-CA", { timeZone: "Africa/Dar_es_Salaam" });

const isExpired = (quote) => Date.now() - new Date(quote.created_at).getTime() > QUOTE_VALID_DAYS * 86400000;

// The buyer may accept again if the booking from their first try was dropped before any payment.
const bookingWasDropped = (quote) => quote.status === "accepted"
    && ["cancelled", "rejected"].includes(quote.booking_status)
    && quote.booking_payment_status === "unpaid";

const present = (quote) => ({
    ...quote,
    expired: quote.status === "pending" && isExpired(quote),
    can_accept: (quote.status === "pending" && !isExpired(quote)) || (bookingWasDropped(quote) && !isExpired(quote))
});

// The chat line tells the other person something happened. A failure here must not undo
// the quote itself, which is already saved.
const postToChat = async (conversationId, senderId, text) => {
    try {
        return await chatService.sendMessage(conversationId, senderId, text);
    } catch (error) {
        logger.warn({ err: error, conversationId }, "could not post quote message");
        return null;
    }
};

exports.listForConversation = async (conversationId, userId) => {
    const conversation = await chatService.assertParticipant(conversationId, userId);
    const quotes = await quoteRepository.findByConversation(conversationId);
    return {
        can_quote: conversation.seller_id === userId && !!conversation.buyer_id,
        quotes: quotes.map(present)
    };
};

exports.createQuote = async (sellerId, conversationId, { service_id: serviceId, title, details, price, delivery_days: deliveryDays }) => {
    const conversation = await chatService.assertParticipant(conversationId, sellerId);

    if (conversation.seller_id !== sellerId || !conversation.buyer_id) {
        throw quoteError("Quotes can only be sent to a buyer in your own chat");
    }

    const service = await serviceRepository.findById(serviceId);
    if (!service || service.provider_id !== sellerId || service.status !== "published" || !service.is_active) {
        throw quoteError("Choose one of your published services");
    }

    if (await quoteRepository.countPending(conversation.id) >= MAX_PENDING_PER_CHAT) {
        throw quoteError("This chat already has several open quotes. Withdraw one first");
    }

    const quoteId = await quoteRepository.create({
        conversationId: conversation.id,
        sellerId,
        buyerId: conversation.buyer_id,
        serviceId: service.id,
        title: title.trim(),
        details: (details || "").trim(),
        price: Number(price),
        deliveryDays: Number(deliveryDays)
    });

    const message = await postToChat(
        conversation.id,
        sellerId,
        `Custom quote: ${title.trim()}. ${money(price)}, delivery in ${Number(deliveryDays)} day(s).`
    );
    if (message) {
        await quoteRepository.setMessageId(quoteId, message.id);
    }

    return present(await quoteRepository.findById(quoteId));
};

const loadFor = async (quoteId, userId, column) => {
    const quote = await quoteRepository.findById(quoteId);
    if (!quote || quote[column] !== userId) {
        throw quoteError("Quote not found", 404);
    }
    return quote;
};

exports.accept = async (buyerId, quoteId) => {
    const quote = await loadFor(quoteId, buyerId, "buyer_id");

    if (quote.status !== "pending" && !bookingWasDropped(quote)) {
        throw quoteError("This quote is no longer open");
    }
    if (isExpired(quote)) {
        throw quoteError("This quote has expired. Ask the seller for a new one");
    }

    const service = await serviceRepository.findById(quote.service_id);
    if (!service || service.status !== "published" || !service.is_active) {
        throw quoteError("The seller is no longer offering this service");
    }

    const today = new Date();
    const bookingId = await quoteRepository.acceptWithBooking({
        quote,
        previousBookingId: quote.status === "accepted" ? quote.booking_id : null,
        bookingReference: bookingReference(),
        startDate: dateInTanzania(today),
        endDate: dateInTanzania(new Date(today.getTime() + quote.delivery_days * 86400000))
    });

    if (!bookingId) {
        throw quoteError("This quote is no longer open");
    }

    await postToChat(quote.conversation_id, buyerId, `Quote accepted: ${quote.title}. ${money(quote.price)}.`);

    return { booking_id: bookingId };
};

const close = async (quote, userId, status, text) => {
    if (!await quoteRepository.closePending(quote.id, status)) {
        throw quoteError("This quote is no longer open");
    }
    await postToChat(quote.conversation_id, userId, `${text}: ${quote.title}.`);
    return present(await quoteRepository.findById(quote.id));
};

exports.decline = async (buyerId, quoteId) =>
    close(await loadFor(quoteId, buyerId, "buyer_id"), buyerId, "declined", "Quote declined");

exports.withdraw = async (sellerId, quoteId) =>
    close(await loadFor(quoteId, sellerId, "seller_id"), sellerId, "withdrawn", "Quote withdrawn");
