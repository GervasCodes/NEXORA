jest.mock("../../../src/modules/quote/quote.repository");
jest.mock("../../../src/modules/service/service.repository");
jest.mock("../../../src/modules/chat/chat.service");

const quoteRepository = require("../../../src/modules/quote/quote.repository");
const serviceRepository = require("../../../src/modules/service/service.repository");
const chatService = require("../../../src/modules/chat/chat.service");
const quoteService = require("../../../src/modules/quote/quote.service");

const SELLER = 10;
const BUYER = 5;
const service = { id: 3, provider_id: SELLER, status: "published", is_active: 1 };
const quote = (overrides = {}) => ({
    id: 1, conversation_id: 7, seller_id: SELLER, buyer_id: BUYER, service_id: 3,
    title: "Logo", price: "50000.00", delivery_days: 4, status: "pending",
    booking_id: null, booking_status: null, booking_payment_status: null,
    created_at: new Date(), ...overrides
});
const input = { service_id: 3, title: "Logo", price: 50000, delivery_days: 4 };

beforeEach(() => {
    jest.resetAllMocks();
    chatService.assertParticipant.mockResolvedValue({ id: 7, seller_id: SELLER, buyer_id: BUYER });
    chatService.sendMessage.mockResolvedValue({ id: 99 });
    serviceRepository.findById.mockResolvedValue(service);
    quoteRepository.countPending.mockResolvedValue(0);
    quoteRepository.create.mockResolvedValue(1);
    quoteRepository.findById.mockResolvedValue(quote());
    quoteRepository.acceptWithBooking.mockResolvedValue(42);
    quoteRepository.closePending.mockResolvedValue(true);
});

describe("sending a quote", () => {
    it("saves it, posts it in the chat and links the message", async () => {
        await quoteService.createQuote(SELLER, 7, input);
        expect(quoteRepository.create).toHaveBeenCalledWith(expect.objectContaining({ buyerId: BUYER, price: 50000 }));
        expect(quoteRepository.setMessageId).toHaveBeenCalledWith(1, 99);
    });

    it("is refused for someone who is not the seller in that chat", async () => {
        await expect(quoteService.createQuote(BUYER, 7, input)).rejects.toThrow("your own chat");
        expect(quoteRepository.create).not.toHaveBeenCalled();
    });

    it("is refused for another seller's service", async () => {
        serviceRepository.findById.mockResolvedValue({ ...service, provider_id: 999 });
        await expect(quoteService.createQuote(SELLER, 7, input)).rejects.toThrow("published services");
        expect(quoteRepository.create).not.toHaveBeenCalled();
    });
});

describe("accepting a quote", () => {
    it("creates one booking at the quoted price", async () => {
        await expect(quoteService.accept(BUYER, 1)).resolves.toEqual({ booking_id: 42 });
        expect(quoteRepository.acceptWithBooking).toHaveBeenCalledWith(expect.objectContaining({ previousBookingId: null }));
    });

    it("is only for the buyer it was sent to", async () => {
        await expect(quoteService.accept(SELLER, 1)).rejects.toThrow("Quote not found");
    });

    it.each(["declined", "withdrawn"])("is refused when the quote is %s", async (status) => {
        quoteRepository.findById.mockResolvedValue(quote({ status }));
        await expect(quoteService.accept(BUYER, 1)).rejects.toThrow("no longer open");
    });

    it("is refused after 14 days", async () => {
        quoteRepository.findById.mockResolvedValue(quote({ created_at: new Date(Date.now() - 15 * 86400000) }));
        await expect(quoteService.accept(BUYER, 1)).rejects.toThrow("expired");
    });

    it("works again when the unpaid booking was cancelled", async () => {
        quoteRepository.findById.mockResolvedValue(quote({
            status: "accepted", booking_id: 8, booking_status: "cancelled", booking_payment_status: "unpaid"
        }));
        await quoteService.accept(BUYER, 1);
        expect(quoteRepository.acceptWithBooking).toHaveBeenCalledWith(expect.objectContaining({ previousBookingId: 8 }));
    });

    it("is refused while the first booking is still live", async () => {
        quoteRepository.findById.mockResolvedValue(quote({
            status: "accepted", booking_id: 8, booking_status: "pending", booking_payment_status: "unpaid"
        }));
        await expect(quoteService.accept(BUYER, 1)).rejects.toThrow("no longer open");
    });

    it("reports a lost race instead of a second booking", async () => {
        quoteRepository.acceptWithBooking.mockResolvedValue(null);
        await expect(quoteService.accept(BUYER, 1)).rejects.toThrow("no longer open");
    });
});

describe("closing a quote", () => {
    it("lets the seller withdraw and the buyer decline, but not the other way round", async () => {
        await quoteService.withdraw(SELLER, 1);
        await quoteService.decline(BUYER, 1);
        await expect(quoteService.withdraw(BUYER, 1)).rejects.toThrow("Quote not found");
        await expect(quoteService.decline(SELLER, 1)).rejects.toThrow("Quote not found");
    });
});
