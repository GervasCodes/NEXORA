import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useSocket } from "../context/SocketContext";
import { useLanguage } from "../context/LanguageContext";
import { useToast } from "../context/ToastContext";
import { formatDate } from "../utils/format";
import { getSharedPoller } from "../utils/sharedPoller";

// Phase 0: with a live socket the poll is only a safety net for a missed push,
// so it slows right down; without one it stays at the old 45 s.
const POLL_INTERVAL_MS = 45000;
const POLL_INTERVAL_WITH_SOCKET_MS = 180000;
// Phase 5 (production error fixes): same reasoning as
// useUnreadMessagesCount.js - a per-request timeout so a stalled poll
// (ERR_QUIC_PROTOCOL_ERROR on flaky mobile connections, per the
// production logs) fails fast rather than hanging.
const REQUEST_TIMEOUT_MS = 10000;

// Notification consolidation (Phase 3): this component used to be
// buyer/seller-only, with a separate AdminNotificationBell.jsx duplicating
// almost all of this file just to point at the admin-only shared feed
// (see migration 059/admin_notifications - one shared row per event, one
// shared read state across every admin, not per-admin). Per the Phase 1
// decision, admin alerts now fold into this single bell instead: for an
// admin account, /notifications, /notifications/unread-count and the
// real-time socket events below all include that shared feed merged in
// alongside the admin's own personal notifications (see
// notification.service.js#getMyNotifications on the backend, which does
// the actual merging). The underlying admin_notifications table and its
// shared-across-every-admin read state are UNCHANGED - only where an
// admin goes to read/acknowledge it changed.
//
// Severity dot color for shared/admin-sourced items only - personal
// items keep the plain teal-dot-if-unread look they've always had, kept
// as a lookup so an unhandled severity value fails visibly (undefined
// class) instead of silently falling through to the wrong color.
const SEVERITY_DOT = {
    info: "bg-teal",
    warning: "bg-mango",
    critical: "bg-coral"
};

export default function NotificationBell() {
    const { user, sessionReady } = useAuth();
    const { socket, connected: socketConnected } = useSocket();
    const { t, language } = useLanguage();
    const toast = useToast();
    const navigate = useNavigate();

    const isAdmin = user?.role === "admin";

    const [open, setOpen] = useState(false);
    const [items, setItems] = useState([]);
    const [unread, setUnread] = useState(0);
    const [loading, setLoading] = useState(false);
    const [justBumped, setJustBumped] = useState(false);
    const rootRef = useRef(null);
    const prevUnreadRef = useRef(0);
    const pollerRef = useRef(null);
    const languageRef = useRef(language);

    // Phase 0: one shared poll per signed-in user for every bell instance (the
    // header mounts two) and every open tab - see utils/sharedPoller.js.
    // The interval is read on each tick, so it follows the socket state.
    const socketConnectedRef = useRef(false);
    socketConnectedRef.current = Boolean(socketConnected);

    const applyUnread = useCallback((count) => {
        if (typeof count !== "number") return;
        if (count > prevUnreadRef.current) setJustBumped(true);
        prevUnreadRef.current = count;
        setUnread(count);
    }, []);

    const fetchList = useCallback(async () => {
        setLoading(true);
        try {
            const { data } = await api.get("/notifications");
            setItems(data.data);
        } catch {
            toast?.error(t("common.somethingWentWrong") || "Something went wrong.");
        } finally {
            setLoading(false);
        }
    }, [toast, t]);

    useEffect(() => {
        if (!user || !sessionReady) return undefined;
        const poller = getSharedPoller({
            key: `notif-unread:${user.id}`,
            fetcher: async () => {
                const { data } = await api.get("/notifications/unread-count", { timeout: REQUEST_TIMEOUT_MS });
                return data.data.unread;
            },
            intervalMs: () => (socketConnectedRef.current ? POLL_INTERVAL_WITH_SOCKET_MS : POLL_INTERVAL_MS)
        });
        pollerRef.current = poller;
        const unsubscribe = poller.subscribe(applyUnread);
        // Notification text is rendered server-side in the account's language, so
        // a language change asks again right away.
        if (languageRef.current !== language) {
            languageRef.current = language;
            poller.refresh();
        }
        return () => {
            unsubscribe();
            pollerRef.current = null;
        };
    }, [user, sessionReady, language, applyUnread]);

    // Real-time: the poll above is just a safety net for missed events (a
    // dropped connection, a tab that was asleep) - this is what makes the
    // bell update the instant notification.service.js's notify() fires,
    // without waiting up to POLL_INTERVAL_MS.
    useEffect(() => {
        if (!user || !socket) return undefined;

        const handleNew = (notification) => {
            prevUnreadRef.current += 1;
            setUnread((c) => c + 1);
            setJustBumped(true);
            setItems((prev) => (prev.length > 0 || open
                ? [{ ...notification, id: String(notification.id), source: "personal" }, ...prev]
                : prev));
        };

        socket.on("notification:new", handleNew);
        return () => socket.off("notification:new", handleNew);
    }, [user, socket, open]);

    // Shared admin feed, merged in for admin accounts only. Tagged with the
    // same `admin:` id prefix and `source: "admin"` the merged GET
    // /notifications response uses, so a socket-delivered item and a
    // fetched one are indistinguishable to handleItemClick/markAsRead below.
    useEffect(() => {
        if (!isAdmin || !socket) return undefined;

        const handleNew = (notification) => {
            prevUnreadRef.current += 1;
            setUnread((c) => c + 1);
            setJustBumped(true);
            setItems((prev) => (prev.length > 0 || open
                ? [{ ...notification, id: `admin:${notification.id}`, source: "admin" }, ...prev]
                : prev));
        };

        socket.on("admin_notification:new", handleNew);
        return () => socket.off("admin_notification:new", handleNew);
    }, [isAdmin, socket, open]);

    useEffect(() => {
        if (open) fetchList();
    }, [open, fetchList]);

    useEffect(() => {
        if (!justBumped) return;
        const timer = setTimeout(() => setJustBumped(false), 700);
        return () => clearTimeout(timer);
    }, [justBumped]);

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    if (!user) return null;

    const handleItemClick = async (item) => {
        setOpen(false);
        if (!item.is_read) {
            setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n)));
            setUnread((c) => Math.max(0, c - 1));
            prevUnreadRef.current = Math.max(0, prevUnreadRef.current - 1);
            // Tell the other bell instance and tabs straight away.
            pollerRef.current?.setValue(prevUnreadRef.current);
            api.put(`/notifications/${item.id}/read`).catch(() => {});
        }

        if (item.source === "admin") {
            // Same routing AdminNotificationBell.jsx used: a shared event
            // about an admin account itself goes to the admins list, any
            // other user-related event goes to the regular users list.
            if (item.related_user_id) {
                navigate(item.type?.startsWith("admin_") ? "/admin/admins" : "/admin/users");
            }
            return;
        }

        // Message-type notifications carry a related_conversation_id
        // instead of a related_order_id - route those straight to the
        // conversation thread rather than falling through with nowhere to
        // go. related_order_id still wins when somehow both are present,
        // matching the order-first precedent this branch already had.
        if (item.related_order_id) navigate(`/orders/${item.related_order_id}`);
        else if (item.related_conversation_id) navigate(`/messages/${item.related_conversation_id}`);
    };

    const handleMarkAllRead = async () => {
        const hadUnread = unread > 0;
        setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
        setUnread(0);
        prevUnreadRef.current = 0;
        pollerRef.current?.setValue(0);
        try {
            await api.put("/notifications/read-all");
        } catch {
            if (hadUnread) toast?.error(t("common.somethingWentWrong") || "Something went wrong.");
        }
    };

    return (
        <div className="relative" ref={rootRef}>
            {/* announce unread-count changes to screen readers, matching the
                cart/messages announcers added to Header.jsx - the visual
                badge below already told sighted users a new notification
                arrived. */}
            <span className="sr-only" role="status" aria-live="polite">
                {unread > 0 ? t("notifications.unreadAnnouncement", { count: unread }) : ""}
            </span>
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-label={t("notifications.title")}
                aria-expanded={open}
                className={`relative text-frost/90 hover:text-azure-light transition-colors shrink-0 ${justBumped ? "animate-ring-once" : ""}`}
            >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-6 h-6">
                    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                {unread > 0 && (
                    <span className={`absolute -top-1.5 -right-1.5 bg-coral text-paper text-[10px] font-sans font-semibold tabular-nums rounded-full min-w-[16px] h-4 px-1 flex items-center justify-center ${justBumped ? "animate-pop-in" : ""}`}>
                        {unread > 99 ? "99+" : unread}
                    </span>
                )}
            </button>

            {open && (
                <div className="absolute right-0 mt-3 w-80 max-w-[90vw] glass-strong text-ink rounded-lg shadow-xl border border-line/60 overflow-hidden animate-scale-in origin-top-right z-50">
                    <div className="flex items-center justify-between px-4 py-3 border-b border-line/60">
                        <p className="text-sm font-semibold">{t("notifications.title")}</p>
                        {unread > 0 && (
                            <button onClick={handleMarkAllRead} className="text-xs text-teal hover:underline">
                                {t("notifications.markAllRead")}
                            </button>
                        )}
                    </div>

                    <div className="max-h-96 overflow-y-auto">
                        {loading && (
                            <div className="p-4 space-y-3">
                                {[0, 1, 2].map((i) => (
                                    <div key={i} className="flex gap-2 animate-fade-in" style={{ animationDelay: `${i * 60}ms` }}>
                                        <div className="skeleton animate-shimmer rounded-full w-2 h-2 mt-1.5 shrink-0" />
                                        <div className="flex-1 space-y-1.5">
                                            <div className="skeleton animate-shimmer rounded h-3 w-3/4" />
                                            <div className="skeleton animate-shimmer rounded h-3 w-1/2" />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}

                        {!loading && items.length === 0 && (
                            <p className="text-sm text-ash text-center py-10 px-4">{t("notifications.empty")}</p>
                        )}

                        {!loading && items.map((item, i) => (
                            <button
                                key={item.id}
                                onClick={() => handleItemClick(item)}
                                className="w-full text-left px-4 py-3 border-b border-line/40 last:border-0 hover:bg-line/20 transition-colors flex gap-2.5 animate-fade-in"
                                style={{ animationDelay: `${Math.min(i, 6) * 30}ms` }}
                            >
                                <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                                    item.is_read ? "bg-transparent" : (item.source === "admin" ? (SEVERITY_DOT[item.severity] || "bg-teal") : "bg-teal")
                                }`} />
                                <span className="flex-1 min-w-0">
                                    <span className={`block text-sm truncate ${item.is_read ? "text-ink/70" : "text-ink font-medium"}`}>
                                        {item.title}
                                    </span>
                                    <span className="block text-xs text-ash line-clamp-2 mt-0.5">{item.message}</span>
                                    <span className="block text-[11px] text-ash mt-1">{formatDate(item.created_at)}</span>
                                </span>
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
