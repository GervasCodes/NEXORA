/**
 * Inbound WhatsApp message handling .
 *
 * A tiny, explicit state machine over whatsapp_sessions - not a real NLU
 * bot. At every step the user is shown a numbered menu and the next
 * message is expected to be one of those numbers; anything else falls
 * back to re-showing the main menu rather than guessing at intent. This
 * keeps the whole thing auditable and cheap, which matters more here
 * than natural-language flexibility - most of what this needs to do
 * (check an order, reach support) fits numbered
 * menus fine.
 *
 * sendOrderUpdate is the other half of the WhatsApp integration - see
 * notification.service.js's `withWhatsApp` leg, which calls the
 * provider directly rather than through here (that path has nothing to
 * do with inbound state).
 */

const whatsappRepository = require("./whatsapp.repository");
const supportService = require("../support/support.service");
const logger = require("../../utils/logger").child({ module: "whatsapp" });


const MAIN_MENU =
    "Karibu NEXORA! 👋\n\n" +
    "Reply with a number:\n" +
    "1 - Track an order\n" +
    "2 - Talk to support\n" +
    "3 - Turn WhatsApp order updates on/off";

const money = (amount) => `TZS ${Number(amount).toLocaleString("en-US")}`;

const showMainMenu = async (phone) => {
    await whatsappRepository.setSession(phone, "idle", {});
    return MAIN_MENU;
};

const ORDER_STATUS_LABELS = {
    pending: "waiting for the seller to process it",
    processing: "being prepared by the seller",
    shipped: "on its way to you",
    delivered: "delivered",
    cancelled: "cancelled"
};

exports.handleIncomingMessage = async (fromPhone, text) => {
    const trimmed = (text || "").trim();

    // Roadmap (WhatsApp/SMS as an Offer-Accept Channel) - a
    // delivery agent replying "YES <offerId>"/"NO <offerId>" to a pickup
    // offer takes priority over the buyer-facing numbered menu below;
    // handleOfferReplyByPhone returns null for anything that isn't that
    // exact shape, so a buyer's "1"/"2"/etc. menu choice is never
    // intercepted here. Lazy require: delivery.service.js is a large
    // module with its own require graph, no need to load it for every
    // ordinary buyer message.
    const deliveryService = require("../delivery/delivery.service");
    const offerReply = await deliveryService.handleOfferReplyByPhone(fromPhone, trimmed, "whatsapp");
    if (offerReply) return offerReply;

    const session = await whatsappRepository.getSession(fromPhone);

    // "0"/"menu"/"hi" always resets to the main menu, regardless of
    // where in the flow the user currently is - a stuck/confused user
    // should never be more than one message away from starting over.
    if (["0", "menu", "hi", "hello", "start"].includes(trimmed.toLowerCase())) {
        return showMainMenu(fromPhone);
    }

    if (session.state === "awaiting_order_number") {
        const order = await whatsappRepository.findOrderByNumberAndPhone(trimmed, fromPhone);
        await whatsappRepository.setSession(fromPhone, "idle", {});
        if (!order) {
            return "I couldn't find an order with that number on this phone number. Reply 0 for the main menu.";
        }
        const statusLabel = ORDER_STATUS_LABELS[order.status] || order.status;
        return `Order ${order.order_number} (${money(order.total_amount)}) is ${statusLabel}. Reply 0 for the main menu.`;
    }

    // Default / "idle" state: interpret the message as a main-menu choice.
    switch (trimmed) {
        case "1":
            await whatsappRepository.setSession(fromPhone, "awaiting_order_number", {});
            return "Sure - what's your order number? (e.g. ORD-XXXXXXXX-1234)";

        case "2": {
            const user = await whatsappRepository.findUserByPhone(fromPhone);
            await supportService.createFromWhatsApp({
                userId: user?.id || null,
                contactPhone: fromPhone,
                body: "Buyer requested support via WhatsApp."
            }).catch((err) => logger.warn({ err, fromPhone }, "whatsapp support ticket creation error"));
            await whatsappRepository.setSession(fromPhone, "idle", {});
            return "Thanks - we've let our support team know. They'll reply here, and you can also see this in the NEXORA app under Support. Reply 0 for the main menu.";
        }

        case "3": {
            const user = await whatsappRepository.findUserByPhone(fromPhone);
            if (!user) {
                return "This phone number isn't linked to a NEXORA account yet, so I can't toggle order updates. Reply 0 for the main menu.";
            }
            const nextValue = !user.whatsapp_order_updates;
            await whatsappRepository.setWhatsAppOptIn(user.id, nextValue);
            await whatsappRepository.setSession(fromPhone, "idle", {});
            return `WhatsApp order updates are now ${nextValue ? "ON" : "OFF"}. Reply 0 for the main menu.`;
        }

        default:
            return showMainMenu(fromPhone);
    }
};
