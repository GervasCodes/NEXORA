import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import api from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useSocket } from "../context/SocketContext";
import { getSharedPoller } from "../utils/sharedPoller";

const POLL_INTERVAL_MS = 45000;
// With a live socket the poll is only a safety net (Phase 0).
const POLL_INTERVAL_WITH_SOCKET_MS = 180000;
// Phase 5 (production error fixes): these polls were periodically
// failing with ERR_QUIC_PROTOCOL_ERROR / QUIC_NETWORK_IDLE_TIMEOUT on
// flaky mobile connections - a per-request timeout means a stalled poll
// fails fast and cleanly instead of hanging until the browser's own
// (much longer) network-level timeout kicks in.
const REQUEST_TIMEOUT_MS = 10000;

// Total unread-message count for the "Messages" nav badge in Header.jsx
// (buyer and seller nav).
//
// Phase 0: uses the shared poller (utils/sharedPoller.js): one timer per user
// however many components ask, no requests while the tab is hidden, and the
// answer is shared with other open tabs.
//
// `enabled` should be false for any role that never sees a "/messages"
// link (delivery agents, admins, signed-out visitors) - there's no point
// polling for a badge nobody can see.
export function useUnreadMessagesCount(enabled) {
    const [unreadCount, setUnreadCount] = useState(0);
    const location = useLocation();
    const { user } = useAuth();
    const { connected } = useSocket() || {};
    const connectedRef = useRef(false);
    connectedRef.current = Boolean(connected);
    const pollerRef = useRef(null);
    const userId = user?.id;

    useEffect(() => {
        if (!enabled || !userId) {
            setUnreadCount(0);
            pollerRef.current = null;
            return undefined;
        }
        const poller = getSharedPoller({
            key: `chat-unread:${userId}`,
            fetcher: async () => {
                const { data } = await api.get("/chat/unread-count", { timeout: REQUEST_TIMEOUT_MS });
                return data.data.unread;
            },
            intervalMs: () => (connectedRef.current ? POLL_INTERVAL_WITH_SOCKET_MS : POLL_INTERVAL_MS)
        });
        pollerRef.current = poller;
        const unsubscribe = poller.subscribe((value) => {
            if (typeof value === "number") setUnreadCount(value);
        });
        return () => {
            unsubscribe();
            pollerRef.current = null;
        };
    }, [enabled, userId]);

    const refresh = useCallback(() => {
        pollerRef.current?.refresh();
    }, []);

    // Visiting the thread list (or a conversation) is what marks messages
    // read server-side, so re-check the count on the way back out instead
    // of leaving the badge stale until the next poll tick.
    useEffect(() => {
        if (enabled && !location.pathname.startsWith("/messages")) {
            refresh();
        }
    }, [location.pathname, enabled, refresh]);

    return unreadCount;
}
