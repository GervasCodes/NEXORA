jest.mock("../../../src/modules/chat/chat.repository");
jest.mock("../../../src/socket/socket");
jest.mock("../../../src/utils/cloudinaryUpload");
jest.mock("../../../src/modules/notification/notification.service");

const chatRepository = require("../../../src/modules/chat/chat.repository");
const socket = require("../../../src/socket/socket");
const notificationService = require("../../../src/modules/notification/notification.service");
const chatService = require("../../../src/modules/chat/chat.service");

beforeEach(() => {
    jest.resetAllMocks();
    chatRepository.findUserFullName.mockResolvedValue(null);
    notificationService.notify.mockResolvedValue(undefined);
    chatRepository.findConversationById.mockResolvedValue({ id: 1, buyer_id: 5, seller_id: 10 });
    chatRepository.createMessage.mockResolvedValue(501);
});

describe("chat.service.sendMessage with reply_to_id", () => {
    it("stores the reply pointer and broadcasts a preview of the original", async () => {
        chatRepository.findReplyTarget.mockResolvedValue({
            id: 40, sender_id: 10, message: "Is it still available?", attachment_type: null, is_deleted: 0
        });

        const saved = await chatService.sendMessage(1, 5, "Yes", undefined, 40);

        expect(chatRepository.findReplyTarget).toHaveBeenCalledWith(1, 40);
        expect(chatRepository.createMessage).toHaveBeenCalledWith(1, 5, "Yes", undefined, 40);
        expect(saved).toEqual(expect.objectContaining({
            reply_to_id: 40, reply_sender_id: 10, reply_message: "Is it still available?"
        }));
        expect(socket.emitNewMessage).toHaveBeenCalledWith(1, expect.objectContaining({ reply_to_id: 40 }));
    });

    it("rejects a reply to a message from another conversation", async () => {
        chatRepository.findReplyTarget.mockResolvedValue(null);
        await expect(chatService.sendMessage(1, 5, "Yes", undefined, 999)).rejects.toThrow("not found");
        expect(chatRepository.createMessage).not.toHaveBeenCalled();
    });

    it("does not leak the text of a deleted original", async () => {
        chatRepository.findReplyTarget.mockResolvedValue({
            id: 41, sender_id: 10, message: "secret", attachment_type: null, is_deleted: 1
        });
        const saved = await chatService.sendMessage(1, 5, "ok", undefined, 41);
        expect(saved.reply_message).toBeNull();
        expect(saved.reply_is_deleted).toBe(true);
    });

    it("a plain message has no reply pointer", async () => {
        const saved = await chatService.sendMessage(1, 5, "hi");
        expect(chatRepository.findReplyTarget).not.toHaveBeenCalled();
        expect(saved.reply_to_id).toBeNull();
    });
});
