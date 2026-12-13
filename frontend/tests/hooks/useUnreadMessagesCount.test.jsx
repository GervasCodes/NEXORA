import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const mockGet = vi.fn();
vi.mock("../../src/api/client", () => ({
    default: { get: (...args) => mockGet(...args) }
}));

// Phase 0: the hook now reads the signed-in user (poll key) and the socket
// state (poll interval), and polls through utils/sharedPoller.js.
vi.mock("../../src/context/AuthContext", () => ({ useAuth: () => ({ user: { id: 42 } }) }));
vi.mock("../../src/context/SocketContext", () => ({ useSocket: () => ({ connected: false }) }));

import { _resetSharedPollers } from "../../src/utils/sharedPoller";
import { useUnreadMessagesCount } from "../../src/hooks/useUnreadMessagesCount";

describe("useUnreadMessagesCount", () => {
    beforeEach(() => {
        mockGet.mockReset();
        _resetSharedPollers();
    });

    it("stays at 0 and never calls the API when disabled", async () => {
        const { result } = renderHook(() => useUnreadMessagesCount(false), { wrapper: MemoryRouter });

        expect(result.current).toBe(0);
        expect(mockGet).not.toHaveBeenCalled();
    });

    it("fetches and reports the unread count when enabled", async () => {
        mockGet.mockResolvedValue({ data: { data: { unread: 4 } } });

        const { result } = renderHook(() => useUnreadMessagesCount(true), { wrapper: MemoryRouter });

        await waitFor(() => expect(result.current).toBe(4));
        // Phase 5 added a per-request timeout to this call (see
        // useUnreadMessagesCount.js) so a stalled poll fails fast instead
        // of hanging - the test needs the full args, not just the URL.
        expect(mockGet).toHaveBeenCalledWith("/chat/unread-count", { timeout: 10000 });
    });

    it("swallows a failed request rather than throwing, leaving the count as-is", async () => {
        mockGet.mockRejectedValue(new Error("network error"));

        const { result } = renderHook(() => useUnreadMessagesCount(true), { wrapper: MemoryRouter });

        await waitFor(() => expect(mockGet).toHaveBeenCalled());
        expect(result.current).toBe(0);
    });
});
