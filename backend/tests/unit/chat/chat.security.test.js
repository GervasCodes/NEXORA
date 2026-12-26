jest.mock("../../../src/modules/chat/chat.repository");
const crypto = require("crypto");
const chatRepository = require("../../../src/modules/chat/chat.repository");
const chatService = require("../../../src/modules/chat/chat.service");
const { encryptText, decryptText, UNREADABLE } = require("../../../src/utils/messageCrypto");

describe("message encryption", () => {
    const previous = process.env.MESSAGE_ENCRYPTION_KEY;
    beforeAll(() => { process.env.MESSAGE_ENCRYPTION_KEY = crypto.randomBytes(32).toString("base64"); });
    afterAll(() => { process.env.MESSAGE_ENCRYPTION_KEY = previous || ""; });

    it("round-trips and hides the text", () => {
        const stored = encryptText("Habari, mzigo uko tayari 📦");
        expect(stored).toMatch(/^enc:v1:/);
        expect(stored).not.toContain("Habari");
        expect(decryptText(stored)).toBe("Habari, mzigo uko tayari 📦");
    });

    it("detects tampering and leaves old plain rows readable", () => {
        const stored = encryptText("pay on delivery");
        const broken = stored.slice(0, -4) + (stored.endsWith("AAA=") ? "BBB=" : "AAA=");
        expect(decryptText(broken)).toBe(UNREADABLE);
        expect(decryptText("old message")).toBe("old message");
    });
});

describe("order chat", () => {
    const parties = { buyerId: 1, sellerIds: [2], agentIds: [3] };
    beforeEach(() => {
        jest.resetAllMocks();
        chatRepository.findOrderParties.mockResolvedValue(parties);
        chatRepository.findOrCreateOrderConversation.mockResolvedValue({ id: 9 });
    });

    it.each([
        [1, "seller", { buyer: 1, seller: 2 }],
        [2, "buyer", { seller: 2, buyer: 1 }],
        [2, "delivery_agent", { seller: 2, delivery_agent: 3 }],
        [3, "seller", { delivery_agent: 3, seller: 2 }]
    ])("user %i can message the %s", async (userId, withRole, expected) => {
        await chatService.startOrderConversation(userId, 50, withRole);
        expect(chatRepository.findOrCreateOrderConversation).toHaveBeenCalledWith(expected, 50);
    });

    it("refuses outsiders and ids that are not on the order", async () => {
        await expect(chatService.startOrderConversation(99, 50, "buyer")).rejects.toThrow("Order not found");
        await expect(chatService.startOrderConversation(1, 50, "seller", 99)).rejects.toThrow("isn't part of this order");
    });
});
