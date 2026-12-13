import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

vi.mock("../../src/api/client", () => ({
    default: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() },
    extractErrorMessage: (err) => err?.response?.data?.message || "Something went wrong"
}));
vi.mock("../../src/context/AuthContext", () => ({
    useAuth: () => ({ user: { id: 1, role: "buyer" }, sessionReady: true })
}));
vi.mock("../../src/context/SocketContext", () => ({ useSocket: () => ({ socket: null }) }));

const STRINGS = {
    "chat.notSent": "Not sent",
    "chat.retry": "Retry",
    "chat.discard": "Delete",
    "chat.reply": "Reply",
    "chat.cancelReply": "Cancel reply",
    "chat.replyingTo": "Replying to {name}",
    "chat.replyOther": "Them",
    "chat.you": "You",
    "chat.unreadDivider": "Unread message",
    "chat.unreadDividerMany": "{count} unread messages",
    "chat.composerPlaceholder": "Write a message",
    "chat.send": "Send message",
    "chat.today": "Today",
    "chat.noMessages": "No messages here yet."
};
vi.mock("../../src/context/LanguageContext", () => ({
    useLanguage: () => ({
        t: (key, params) => {
            const template = STRINGS[key] || key;
            return params ? template.replace(/\{(\w+)\}/g, (m, k) => params[k] ?? "") : template;
        }
    })
}));

import api from "../../src/api/client";
import ConversationThread from "../../src/pages/ConversationThread";

const NOW = new Date().toISOString();
const history = [
    { id: 10, sender_id: 2, message: "Is the phone still available?", is_read: true, created_at: NOW, reactions: [] },
    { id: 11, sender_id: 2, message: "Can you deliver today?", is_read: false, created_at: NOW, reactions: [] },
    { id: 12, sender_id: 2, message: "Please answer soon", is_read: false, created_at: NOW, reactions: [] }
];

const renderPage = () =>
    render(
        <MemoryRouter initialEntries={["/messages/5"]}>
            <Routes>
                <Route path="/messages/:id" element={<ConversationThread />} />
            </Routes>
        </MemoryRouter>
    );

beforeEach(() => {
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    api.get.mockReset();
    api.post.mockReset();
    api.put.mockReset();
    api.put.mockResolvedValue({ data: {} });
    api.get.mockResolvedValue({ data: { data: history } });
});

const typeAndSend = (text) => {
    fireEvent.change(screen.getByPlaceholderText("Write a message"), { target: { value: text } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
};

describe("unread divider", () => {
    it("marks the first unread message from the other person", async () => {
        renderPage();
        const divider = await screen.findByRole("separator", { name: "2 unread messages" });
        expect(divider).toBeInTheDocument();
        // It sits above the first unread message, not above the read one.
        const unread = screen.getByText("Can you deliver today?");
        expect(divider.compareDocumentPosition(unread) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
});

describe("sending, failure and retry", () => {
    it("shows the message at once, then replaces it with the saved copy", async () => {
        let resolvePost;
        api.post.mockReturnValue(new Promise((r) => { resolvePost = r; }));
        renderPage();
        await screen.findByText("Please answer soon");

        typeAndSend("Yes, within an hour");
        expect(await screen.findByText("Yes, within an hour")).toBeInTheDocument();
        expect(screen.getByLabelText("chat.sending")).toBeInTheDocument();

        resolvePost({ data: { data: { id: 99, sender_id: 1, message: "Yes, within an hour", created_at: NOW } } });
        await waitFor(() => expect(screen.queryByLabelText("chat.sending")).not.toBeInTheDocument());
        expect(screen.getAllByText("Yes, within an hour")).toHaveLength(1);
    });

    it("keeps a failed message, offers Retry, and sends it again", async () => {
        api.post.mockRejectedValueOnce({ response: { data: { message: "Network lost" } } });
        renderPage();
        await screen.findByText("Please answer soon");

        typeAndSend("On my way");
        expect(await screen.findByText("Not sent")).toBeInTheDocument();
        expect(screen.getByText("On my way")).toBeInTheDocument();

        api.post.mockResolvedValueOnce({ data: { data: { id: 100, sender_id: 1, message: "On my way", created_at: NOW } } });
        fireEvent.click(screen.getByRole("button", { name: "Retry" }));

        await waitFor(() => expect(screen.queryByText("Not sent")).not.toBeInTheDocument());
        expect(api.post).toHaveBeenCalledTimes(2);
        expect(screen.getAllByText("On my way")).toHaveLength(1);
    });

    it("lets the person discard a failed message", async () => {
        api.post.mockRejectedValueOnce(new Error("offline"));
        renderPage();
        await screen.findByText("Please answer soon");
        typeAndSend("Never mind");
        await screen.findByText("Not sent");
        fireEvent.click(screen.getByRole("button", { name: "Delete" }));
        expect(screen.queryByText("Never mind")).not.toBeInTheDocument();
    });
});

describe("reply", () => {
    it("sends reply_to_id and shows the quoted original", async () => {
        api.post.mockResolvedValue({
            data: { data: { id: 101, sender_id: 1, message: "Yes", created_at: NOW, reply_to_id: 11, reply_sender_id: 2, reply_message: "Can you deliver today?" } }
        });
        renderPage();
        await screen.findByText("Please answer soon");

        // Reply button on the other person's message (hover control, in the DOM for keyboard users).
        const replyButtons = screen.getAllByRole("button", { name: "Reply" });
        fireEvent.click(replyButtons[1]); // message id 11
        expect(screen.getByTestId("reply-bar")).toHaveTextContent("Replying to Them");

        typeAndSend("Yes");
        await waitFor(() => expect(api.post).toHaveBeenCalled());
        expect(api.post.mock.calls[0][1]).toEqual({ message: "Yes", reply_to_id: 11 });
        await waitFor(() => expect(screen.queryByTestId("reply-bar")).not.toBeInTheDocument());
    });

    it("can cancel a reply before sending", async () => {
        renderPage();
        await screen.findByText("Please answer soon");
        fireEvent.click(screen.getAllByRole("button", { name: "Reply" })[0]);
        fireEvent.click(screen.getByRole("button", { name: "Cancel reply" }));
        expect(screen.queryByTestId("reply-bar")).not.toBeInTheDocument();
    });
});
