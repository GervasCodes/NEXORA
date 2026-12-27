jest.mock("../src/config/db", () => ({ query: jest.fn() }));
const db = require("../src/config/db");
const cleanReply = require("../src/modules/ai/cleanReply");
const conversations = require("../src/modules/ai/conversation.service");

test("strips markdown but keeps prices and paths", () => {
    expect(cleanReply("## Plans\n* **Basic**: Tsh 15,000/month\n- see /orders")).toBe("Plans\n• Basic: Tsh 15,000/month\n• see /orders");
});
test("cannot read or delete another user's chat", async () => {
    db.query.mockResolvedValue([[]]);
    await expect(conversations.get(5, 9)).rejects.toThrow("not found");
    await expect(conversations.remove(5, 9)).rejects.toThrow("not found");
});
test("long chats keep a digest plus the latest messages", async () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `m${i}` })).reverse();
    db.query.mockResolvedValue([rows]);
    const history = await conversations.history(1);
    expect(history).toHaveLength(12);
    expect(history[0].content).toContain("m0");
});

it("removes page placeholders, tags and arrows but keeps real text", () => {
    expect(cleanReply("Track it at /orders/<id>/tracking.<br>Open Orders -> Track. Help is 24/7."))
        .toBe("Track it at /orders.\nOpen Orders, Track. Help is 24/7.");
});
