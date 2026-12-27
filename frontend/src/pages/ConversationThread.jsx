import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import api, { extractErrorMessage } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { useSocket } from "../context/SocketContext";
import MessageBubble from "../components/chat/MessageBubble";
import TypingIndicator from "../components/chat/TypingIndicator";
import ImageLightbox from "../components/chat/ImageLightbox";
import MessageSearch from "../components/chat/MessageSearch";
import DateSeparator from "../components/chat/DateSeparator";
import ChatWallpaperPicker from "../components/chat/ChatWallpaperPicker";
import ThreadSkeleton from "../components/chat/ThreadSkeleton";
import UnreadDivider from "../components/chat/UnreadDivider";
import AttachmentPreview from "../components/chat/AttachmentPreview";
import QuoteCard from "../components/chat/QuoteCard";
import QuoteForm from "../components/chat/QuoteForm";
import useChatQuotes from "../hooks/useChatQuotes";
import useKeyboardViewport from "../hooks/useKeyboardViewport";
import { countUnread, findFirstUnreadId, isLocalId, settleLocalMessage } from "../utils/chatThread";
import PageMeta from "../components/PageMeta";
import { ImageIcon, ChatIcon } from "../components/Icons";
import { formatDate } from "../utils/format";
import { getWallpaper, loadStoredWallpaperId, storeWallpaperId } from "../utils/chatWallpaper";

// How long the "user is typing…" indicator stays up after the last
// typing_start with no follow-up typing_stop (covers a tab closing or a
// dropped connection instead of leaving it stuck forever).
const TYPING_TIMEOUT_MS = 5000;
// How long to wait after the last keystroke before emitting typing_stop.
const TYPING_STOP_DELAY_MS = 2000;
const MAX_ATTACHMENT_MB = 15;

export default function ConversationThread() {
    const { id } = useParams();
    const { user, sessionReady } = useAuth();
    const { t } = useLanguage();
    const { socket } = useSocket();
    const navigate = useNavigate();

    const [messages, setMessages] = useState([]);
    const [loading, setLoading] = useState(true);
    const [draft, setDraft] = useState("");
    const [error, setError] = useState("");
    const [confirmingClear, setConfirmingClear] = useState(false);
    const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
    const [clearing, setClearing] = useState(false);
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    const [deletingChat, setDeletingChat] = useState(false);
    const [otherTyping, setOtherTyping] = useState(false);
    const [attachmentFile, setAttachmentFile] = useState(null);
    const [replyingTo, setReplyingTo] = useState(null);
    const [firstUnreadId, setFirstUnreadId] = useState(null);
    const [unreadAtOpen, setUnreadAtOpen] = useState(0);
    const [newBelow, setNewBelow] = useState(0);
    const [searchOpen, setSearchOpen] = useState(false);
    const [lightboxSrc, setLightboxSrc] = useState(null);
    const [highlightedId, setHighlightedId] = useState(null);
    const [wallpaperPickerOpen, setWallpaperPickerOpen] = useState(false);
    const [wallpaperId, setWallpaperId] = useState(loadStoredWallpaperId);
    // Phase 8 sub-phase 3 (empty & loading states): distinguishes "the
    // history fetch actually failed" from "this is a genuinely brand-new
    // conversation" - both leave `messages` at `[]`, but they need very
    // different treatment (a retry vs. a friendly "say hello" placeholder).
    // Kept separate from the generic `error` string below, which is also
    // reused for later send/react/delete failures unrelated to this.
    const [loadFailed, setLoadFailed] = useState(false);

    const { quotes, canQuote, reload: reloadQuotes } = useChatQuotes(
        id,
        messages[messages.length - 1]?.id,
        Boolean(sessionReady && (user?.role === "buyer" || user?.role === "seller"))
    );
    const [quoteFormOpen, setQuoteFormOpen] = useState(false);
    const [quoteBusy, setQuoteBusy] = useState(false);

    const respondToQuote = async (quote, action) => {
        if (action !== "accept" && !window.confirm(t(`quote.confirm.${action}`))) return;
        setQuoteBusy(true);
        setError("");
        try {
            const { data } = await api.post(`/quotes/${quote.id}/${action}`);
            if (action === "accept") navigate(`/bookings/${data.data.booking_id}`);
        } catch (err) {
            setError(extractErrorMessage(err));
        } finally {
            setQuoteBusy(false);
            reloadQuotes();
        }
    };

    const bottomRef = useRef(null);
    const cameraInputRef = useRef(null);
    const recorderRef = useRef(null);
    const recordChunksRef = useRef([]);
    const recordTimerRef = useRef(null);
    const [recording, setRecording] = useState(false);
    const [recordSeconds, setRecordSeconds] = useState(0);
    const composerRef = useRef(null);
    const fileInputRef = useRef(null);
    const typingStopTimer = useRef(null);
    const otherTypingTimer = useRef(null);
    const isTypingRef = useRef(false);
    // Whether the very first (history) render of this conversation has
    // already been scrolled into place - see the scrollIntoView effect
    // below for why this matters.
    const hasAutoScrolledRef = useRef(false);
    const listRef = useRef(null);
    const nearBottomRef = useRef(true);
    const lastMessageIdRef = useRef(null);
    // Retry payloads for messages that have not reached the server yet,
    // keyed by their local id. Kept out of React state: files are not
    // serialisable and nothing renders from them.
    const pendingRef = useRef(new Map());
    const localCounterRef = useRef(0);
    const { keyboardOpen, height: viewportHeight, offsetTop: viewportTop } = useKeyboardViewport();

    const loadMessages = () => {
        setLoading(true);
        setLoadFailed(false);
        hasAutoScrolledRef.current = false;
        api.get(`/chat/conversations/${id}/messages`)
            .then(({ data }) => {
                // Work out the unread boundary BEFORE the read receipt PUT
                // marks everything as read.
                setFirstUnreadId(findFirstUnreadId(data.data, user.id));
                setUnreadAtOpen(countUnread(data.data, user.id));
                setNewBelow(0);
                lastMessageIdRef.current = null;
                setMessages(data.data);
            })
            .catch(() => {
                // The dedicated loadFailed banner below already surfaces this
                // message with its own role="alert" and a retry action -
                // also setting the generic `error` string here duplicated it
                // as a second, redundant role="alert" element on the page.
                setLoadFailed(true);
            })
            .finally(() => setLoading(false));
    };

    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(loadMessages, [id]);

    // Phase 5 (production error fixes): split out from the fetch effect
    // above. `PUT .../read` is a mutating request, so it needs the
    // X-CSRF-Token header - but that header is only populated once
    // AuthContext's own /auth/me bootstrap resolves and calls
    // setCsrfToken() (see api/client.js / AuthContext.jsx). On a fresh
    // load straight into a conversation (a deep link, or a hard
    // refresh while already on a thread), this effect used to fire the
    // PUT immediately alongside the GET above, before that token existed
    // - producing a real, and confirmed-recurring, 403
    // CSRF_TOKEN_INVALID that then triggered AuthContext's "please
    // refresh the page" prompt for what was really just an unhydrated
    // token, not an actually invalid session. Gating on `sessionReady`
    // (the same flag AuthContext's own comment says every consumer of a
    // protected endpoint should gate on) waits for that bootstrap to
    // finish first. The message list itself is fetched via GET above,
    // which carries no CSRF requirement, so it's left ungated and loads
    // immediately as before.
    useEffect(() => {
        if (!sessionReady) return;
        api.put(`/chat/conversations/${id}/read`).catch(() => {});
    }, [id, sessionReady]);

    useEffect(() => {
        if (!socket) return;

        socket.emit("join_conversation", id);

        const handleNewMessage = (payload) => {
            if (String(payload.conversation_id) !== String(id)) return;
            setMessages((prev) =>
                prev.some((m) => m.id === payload.id) ? prev : [...prev, { reactions: [], ...payload }]
            );
            if (payload.sender_id !== user.id) {
                api.put(`/chat/conversations/${id}/read`).catch(() => {});
                setOtherTyping(false);
            }
        };

        const handleMessageDeleted = (payload) => {
            if (String(payload.conversation_id) !== String(id)) return;
            setMessages((prev) =>
                prev.map((m) => (m.id === payload.id ? { ...m, is_deleted: true, message: "" } : m))
            );
        };

        const handleTyping = (payload) => {
            if (String(payload.conversation_id) !== String(id) || payload.user_id === user.id) return;
            setOtherTyping(payload.is_typing);
            clearTimeout(otherTypingTimer.current);
            if (payload.is_typing) {
                otherTypingTimer.current = setTimeout(() => setOtherTyping(false), TYPING_TIMEOUT_MS);
            }
        };

        const handleMessagesRead = (payload) => {
            if (String(payload.conversation_id) !== String(id) || payload.reader_id === user.id) return;
            const now = new Date();
            setMessages((prev) =>
                prev.map((m) => (m.sender_id === user.id && !m.read_at ? { ...m, read_at: now, delivered_at: m.delivered_at || now } : m))
            );
        };

        const handleReactionUpdated = (payload) => {
            if (String(payload.conversation_id) !== String(id)) return;
            const reactions = groupReactionsForViewer(payload.reactions, user.id);
            setMessages((prev) =>
                prev.map((m) => (m.id === payload.message_id ? { ...m, reactions } : m))
            );
        };

        socket.on("new_message", handleNewMessage);
        socket.on("message_deleted", handleMessageDeleted);
        socket.on("typing", handleTyping);
        socket.on("messages_read", handleMessagesRead);
        socket.on("reaction_updated", handleReactionUpdated);

        return () => {
            socket.emit("leave_conversation", id);
            socket.off("new_message", handleNewMessage);
            socket.off("message_deleted", handleMessageDeleted);
            socket.off("typing", handleTyping);
            socket.off("messages_read", handleMessagesRead);
            socket.off("reaction_updated", handleReactionUpdated);
            clearTimeout(otherTypingTimer.current);
            clearTimeout(typingStopTimer.current);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [socket, id]);

    // Auto-scroll rules: the first population of a conversation jumps to the
    // unread divider (or the bottom when nothing is unread) with no
    // animation; later messages scroll smoothly when the viewer sent them or
    // is already near the bottom. If the viewer scrolled up to read history,
    // a "new messages" pill is shown instead of yanking the list away.
    useEffect(() => {
        if (messages.length === 0) return;
        const last = messages[messages.length - 1];
        const lastChanged = lastMessageIdRef.current !== last.id;
        lastMessageIdRef.current = last.id;

        if (!hasAutoScrolledRef.current) {
            hasAutoScrolledRef.current = true;
            const divider = document.getElementById("chat-unread-divider");
            if (divider) divider.scrollIntoView({ block: "start" });
            else bottomRef.current?.scrollIntoView({ behavior: "auto" });
            return;
        }
        if (!lastChanged) return;
        if (last.sender_id === user.id || nearBottomRef.current) {
            bottomRef.current?.scrollIntoView({ behavior: "smooth" });
        } else if (!isLocalId(last.id)) {
            setNewBelow((n) => n + 1);
        }
    }, [messages, user.id]);

    const handleListScroll = () => {
        const el = listRef.current;
        if (!el) return;
        const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
        nearBottomRef.current = nearBottom;
        if (nearBottom) setNewBelow(0);
    };

    const scrollToNewest = () => {
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
        setNewBelow(0);
    };

    // When the on-screen keyboard opens or closes the visible area changes
    // size: keep the newest message in view if the viewer was at the bottom.
    useEffect(() => {
        if (nearBottomRef.current) bottomRef.current?.scrollIntoView({ behavior: "auto" });
    }, [keyboardOpen, viewportHeight]);

    // Local-day comparison (not a UTC one) so "Today"/"Yesterday" match
    // what the reader's own clock says, the same reasoning
    // formatTimeRemaining (utils/format.js) already applies elsewhere.
    const isSameDay = (a, b) => {
        const da = new Date(a);
        const db = new Date(b);
        return (
            da.getFullYear() === db.getFullYear() &&
            da.getMonth() === db.getMonth() &&
            da.getDate() === db.getDate()
        );
    };

    const dateSeparatorLabel = (dateString) => {
        const now = new Date();
        if (isSameDay(dateString, now)) return t("chat.today");
        const yesterday = new Date(now);
        yesterday.setDate(now.getDate() - 1);
        if (isSameDay(dateString, yesterday)) return t("chat.yesterday");
        return formatDate(dateString);
    };

    const wallpaper = getWallpaper(wallpaperId);
    const handleSelectWallpaper = (id) => {
        setWallpaperId(id);
        storeWallpaperId(id);
        setWallpaperPickerOpen(false);
    };

    // Raw reaction rows -> the same { emoji, count, userIds, mine } shape
    // the initial REST fetch already returns (see chat.service.js's
    // groupReactions), so live socket updates render identically to a
    // freshly-loaded conversation.
    const groupReactionsForViewer = (rows, viewerId) => {
        const byEmoji = {};
        for (const row of rows) {
            const entry = (byEmoji[row.emoji] ||= { emoji: row.emoji, count: 0, userIds: [], mine: false });
            entry.count += 1;
            entry.userIds.push(row.user_id);
            if (row.user_id === viewerId) entry.mine = true;
        }
        return Object.values(byEmoji);
    };

    const emitTyping = () => {
        if (!socket) return;
        if (!isTypingRef.current) {
            isTypingRef.current = true;
            socket.emit("typing_start", id);
        }
        clearTimeout(typingStopTimer.current);
        typingStopTimer.current = setTimeout(() => {
            isTypingRef.current = false;
            socket.emit("typing_stop", id);
        }, TYPING_STOP_DELAY_MS);
    };

    const stopTypingNow = () => {
        clearTimeout(typingStopTimer.current);
        if (isTypingRef.current && socket) {
            isTypingRef.current = false;
            socket.emit("typing_stop", id);
        }
    };

    // Grow the composer with its content (up to its max-h), shrink back
    // when it's cleared after sending.
    useEffect(() => {
        const el = composerRef.current;
        if (!el) return;
        el.style.height = "auto";
        el.style.height = `${el.scrollHeight}px`;
    }, [draft]);

    // Enter sends, Shift+Enter inserts a new line. On touch keyboards the
    // Enter key is left alone so it keeps meaning "new line".
    const handleComposerKeyDown = (e) => {
        if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
        if (window.matchMedia?.("(pointer: coarse)").matches) return;
        e.preventDefault();
        e.currentTarget.form?.requestSubmit();
    };

    const QUICK_REPLIES = [
        t("chat.quickReply.thanks"),
        t("chat.quickReply.available"),
        t("chat.quickReply.shipToday"),
        t("chat.quickReply.sendLocation")
    ];

    const insertQuickReply = (text) => {
        setDraft((prev) => (prev.trim() ? `${prev.trimEnd()} ${text}` : text));
        composerRef.current?.focus();
    };

    // Voice notes: record with the browser's MediaRecorder, then hand the
    // result to the normal attachment flow (preview, then Send).
    const stopRecordTimer = () => {
        clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
    };

    const startRecording = async () => {
        setError("");
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
            setError(t("chat.voice.unsupported"));
            return;
        }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const recorder = new MediaRecorder(stream);
            recordChunksRef.current = [];
            recorder.ondataavailable = (e) => { if (e.data.size > 0) recordChunksRef.current.push(e.data); };
            recorder.onstop = () => {
                stream.getTracks().forEach((track) => track.stop());
                const type = recorder.mimeType || "audio/webm";
                const blob = new Blob(recordChunksRef.current, { type });
                if (blob.size > 0 && recorder.cancelled !== true) {
                    const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
                    setAttachmentFile(new File([blob], `voice-note.${ext}`, { type }));
                }
            };
            recorder.start();
            recorderRef.current = recorder;
            setRecordSeconds(0);
            setRecording(true);
            recordTimerRef.current = setInterval(() => setRecordSeconds((s) => s + 1), 1000);
        } catch (err) {
            // NotFoundError = no microphone; anything else (NotAllowedError, policy block) = permission.
            setError(err?.name === "NotFoundError" ? t("voice.err.audio-capture") : t("chat.voice.denied"));
        }
    };

    const finishRecording = (cancel = false) => {
        const recorder = recorderRef.current;
        stopRecordTimer();
        setRecording(false);
        if (!recorder || recorder.state === "inactive") return;
        recorder.cancelled = cancel;
        recorder.stop();
        recorderRef.current = null;
    };

    useEffect(() => () => {
        stopRecordTimer();
        const recorder = recorderRef.current;
        if (recorder && recorder.state !== "inactive") {
            recorder.cancelled = true;
            recorder.stop();
        }
    }, []);

    const handleDraftChange = (e) => {
        setDraft(e.target.value);
        if (e.target.value.trim()) emitTyping();
        else stopTypingNow();
    };

    const handleFileSelect = (e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;

        if (file.size > MAX_ATTACHMENT_MB * 1024 * 1024) {
            setError(t("chat.attachmentTooLarge", { size: MAX_ATTACHMENT_MB }));
            return;
        }
        setError("");
        setAttachmentFile(file);
    };

    const attachmentKind = (file) => {
        const type = file.type || "";
        if (type.startsWith("image/")) return "image";
        if (type.startsWith("video/")) return "video";
        if (type.startsWith("audio/")) return "audio";
        return "file";
    };

    const patchLocal = useCallback((localId, patch) => {
        setMessages((prev) => prev.map((m) => (m.id === localId ? { ...m, ...patch } : m)));
    }, []);

    // Sends (or re-sends) one queued message. The bubble is already in the
    // thread; this only moves it through sending -> sent / failed.
    const deliver = async (localId) => {
        const job = pendingRef.current.get(localId);
        if (!job) return;
        const { text, file, replyToId } = job;
        patchLocal(localId, { client_status: "sending", client_progress: file ? 0 : null });

        try {
            let response;
            if (file) {
                const formData = new FormData();
                formData.append("file", file);
                if (text) formData.append("message", text);
                if (replyToId) formData.append("reply_to_id", String(replyToId));
                response = await api.post(`/chat/conversations/${id}/attachments`, formData, {
                    headers: { "Content-Type": "multipart/form-data" },
                    onUploadProgress: (evt) => {
                        if (evt.total) patchLocal(localId, { client_progress: Math.round((evt.loaded / evt.total) * 100) });
                    }
                });
            } else {
                response = await api.post(`/chat/conversations/${id}/messages`, {
                    message: text,
                    ...(replyToId ? { reply_to_id: replyToId } : {})
                });
            }
            pendingRef.current.delete(localId);
            if (job.blobUrl) URL.revokeObjectURL(job.blobUrl);
            setMessages((prev) => settleLocalMessage(prev, localId, response.data.data));
        } catch (err) {
            patchLocal(localId, { client_status: "failed", client_progress: null, client_error: extractErrorMessage(err) });
        }
    };

    const handleSend = (e) => {
        e.preventDefault();
        const text = draft.trim();
        if (!text && !attachmentFile) return;

        stopTypingNow();
        setError("");

        const localId = `local-${Date.now()}-${localCounterRef.current++}`;
        const file = attachmentFile;
        const blobUrl = file && typeof URL?.createObjectURL === "function" ? URL.createObjectURL(file) : null;
        const target = replyingTo;

        pendingRef.current.set(localId, { text, file, replyToId: target?.id || null, blobUrl });

        const optimistic = {
            id: localId,
            conversation_id: id,
            sender_id: user.id,
            message: text,
            created_at: new Date().toISOString(),
            reactions: [],
            client_status: "sending",
            client_progress: file ? 0 : null,
            reply_to_id: target?.id || null,
            reply_sender_id: target ? target.sender_id : null,
            reply_message: target && !target.is_deleted ? target.message : null,
            reply_attachment_type: target && !target.is_deleted ? target.attachment_type || null : null,
            reply_is_deleted: target ? !!target.is_deleted : null,
            attachment_url: blobUrl,
            attachment_type: file ? attachmentKind(file) : null,
            attachment_name: file?.name || null,
            attachment_size: file?.size || null
        };
        setMessages((prev) => [...prev, optimistic]);
        setDraft("");
        setAttachmentFile(null);
        setReplyingTo(null);
        deliver(localId);
    };

    const handleRetry = (localId) => deliver(localId);

    const handleDiscard = (localId) => {
        const job = pendingRef.current.get(localId);
        if (job?.blobUrl) URL.revokeObjectURL(job.blobUrl);
        pendingRef.current.delete(localId);
        setMessages((prev) => prev.filter((m) => m.id !== localId));
    };

    const handleReply = (message) => {
        setReplyingTo(message);
        composerRef.current?.focus();
    };

    useEffect(() => {
        const jobs = pendingRef.current;
        return () => {
            jobs.forEach((job) => job.blobUrl && URL.revokeObjectURL(job.blobUrl));
        };
    }, []);

    const handleDeleteMessage = async (messageId) => {
        let original = null;
        setMessages((prev) =>
            prev.map((m) => {
                if (m.id !== messageId) return m;
                original = m;
                return { ...m, is_deleted: true, message: "", attachment_url: null };
            })
        );

        try {
            await api.delete(`/chat/conversations/${id}/messages/${messageId}`);
        } catch (err) {
            // Put it back: it's still there for the other person.
            if (original) setMessages((prev) => prev.map((m) => (m.id === messageId ? original : m)));
            setError(extractErrorMessage(err));
        }
    };

    const handleReact = async (messageId, emoji) => {
        // Optimistic - the reaction_updated socket event (or the REST
        // response for a sender with no socket) will reconcile shortly.
        setMessages((prev) =>
            prev.map((m) => {
                if (m.id !== messageId) return m;
                const existing = m.reactions.find((r) => r.emoji === emoji);
                const reactions = existing
                    ? m.reactions.map((r) => (r.emoji === emoji ? { ...r, count: r.count + 1, mine: true } : r))
                    : [...m.reactions, { emoji, count: 1, userIds: [user.id], mine: true }];
                return { ...m, reactions };
            })
        );

        try {
            await api.post(`/chat/conversations/${id}/messages/${messageId}/reactions`, { emoji });
        } catch (err) {
            setError(extractErrorMessage(err));
        }
    };

    const handleRemoveReaction = async (messageId, emoji) => {
        setMessages((prev) =>
            prev.map((m) => {
                if (m.id !== messageId) return m;
                const reactions = m.reactions
                    .map((r) => (r.emoji === emoji ? { ...r, count: r.count - 1, mine: false } : r))
                    .filter((r) => r.count > 0);
                return { ...m, reactions };
            })
        );

        try {
            await api.delete(`/chat/conversations/${id}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}`);
        } catch (err) {
            setError(extractErrorMessage(err));
        }
    };

    const handleClearChat = async () => {
        setClearing(true);
        setError("");
        try {
            await api.post(`/chat/conversations/${id}/clear`);
            setMessages([]);
            setConfirmingClear(false);
        } catch (err) {
            setError(extractErrorMessage(err));
        } finally {
            setClearing(false);
        }
    };

    const handleDeleteChat = async () => {
        setDeletingChat(true);
        setError("");
        try {
            await api.delete(`/chat/conversations/${id}`);
            navigate("/messages");
        } catch (err) {
            setError(extractErrorMessage(err));
            setDeletingChat(false);
        }
    };

    const jumpToMessage = (messageId) => {
        setSearchOpen(false);
        const el = document.getElementById(`message-${messageId}`);
        if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
            setHighlightedId(messageId);
            setTimeout(() => setHighlightedId(null), 1500);
        }
    };

    if (loading) return <ThreadSkeleton />;

    return (
        <div
            className="max-w-2xl lg:max-w-4xl mx-auto px-4 sm:px-6 pb-4 flex flex-col h-screen supports-[height:100dvh]:h-[100dvh]"
            style={keyboardOpen ? { height: `${viewportHeight}px`, transform: `translateY(${viewportTop}px)` } : undefined}
        >
            <PageMeta title="Conversation" noIndex />
            {/* Phase 4 (SEO Supporting, H1 audit): this page has no heading
                anywhere - just a "← All messages" back link and the action
                bar. A screen reader gets no page-title announcement at all
                on navigating in. This component doesn't load the other
                participant's name (only message content), so rather than
                fabricate one, this mirrors PageMeta's own "Conversation"
                title above - visually hidden so the existing header layout
                is untouched. */}
            <h1 className="sr-only">Conversation</h1>
            <div className="flex items-center justify-between mb-2 gap-2 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] sticky top-0 z-10 bg-paper border-b border-line/60 -mx-4 px-4 sm:-mx-6 sm:px-6">
                <Link to="/messages" className="text-sm text-teal hover:underline inline-block shrink-0 py-1">
                    ← {t("chat.allMessages")}
                </Link>

                {!confirmingClear && !confirmingDelete && (
                    <button
                        type="button"
                        onClick={() => setHeaderMenuOpen((v) => !v)}
                        aria-expanded={headerMenuOpen}
                        aria-label={t("messages.actionsAria")}
                        className="sm:hidden w-10 h-9 flex items-center justify-center text-ash text-xl"
                    >
                        ⋮
                    </button>
                )}

                {!confirmingClear && !confirmingDelete && (
                    // A drop-down on phones (four labels don't fit on one line), a row on wider screens.
                    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- only closes the menu after one of its buttons is used
                    <div
                        onClick={(e) => e.target.closest("[data-closes-menu]") && setHeaderMenuOpen(false)}
                        className={`${headerMenuOpen ? "flex" : "hidden"} absolute right-3 top-full z-20 flex-col items-start gap-4 bg-paper border border-line rounded-md shadow-lg px-4 py-3 sm:static sm:flex sm:flex-row sm:items-center sm:gap-3 sm:border-0 sm:shadow-none sm:p-0`}
                    >
                        <button
                            type="button"
                            data-closes-menu
                            onClick={() => setSearchOpen((v) => !v)}
                            className="text-xs text-ash hover:text-ink transition-colors"
                            aria-label={t("chat.searchAria")}
                        >
                            {t("chat.search")}
                        </button>
                        <div className="relative">
                            <button
                                type="button"
                                onClick={() => setWallpaperPickerOpen((v) => !v)}
                                className="text-xs text-ash hover:text-ink transition-colors"
                                aria-label={t("chat.wallpaperAria")}
                            >
                                {t("chat.wallpaper")}
                            </button>
                            {wallpaperPickerOpen && (
                                <ChatWallpaperPicker
                                    activeId={wallpaperId}
                                    onSelect={handleSelectWallpaper}
                                    onClose={() => setWallpaperPickerOpen(false)}
                                />
                            )}
                        </div>
                        <button
                            type="button"
                            data-closes-menu
                            onClick={() => setConfirmingClear(true)}
                            className="text-xs text-ash hover:text-coral transition-colors"
                        >
                            {t("chat.clearChat")}
                        </button>
                        <button
                            type="button"
                            data-closes-menu
                            onClick={() => setConfirmingDelete(true)}
                            className="text-xs text-ash hover:text-coral transition-colors"
                        >
                            {t("chat.deleteChat")}
                        </button>
                    </div>
                )}

                {confirmingClear && (
                    <div className="flex items-center gap-2 text-xs">
                        <span className="text-ash">{t("chat.clearForYou")}</span>
                        <button
                            type="button"
                            onClick={handleClearChat}
                            disabled={clearing}
                            className="text-coral font-medium hover:underline disabled:opacity-60"
                        >
                            {clearing ? t("chat.clearing") : t("chat.confirmClear")}
                        </button>
                        <button type="button" onClick={() => setConfirmingClear(false)} className="text-ash hover:text-ink">
                            {t("common.cancel")}
                        </button>
                    </div>
                )}

                {confirmingDelete && (
                    <div className="flex items-center gap-2 text-xs">
                        <span className="text-ash">{t("chat.deleteConversationConfirm")}</span>
                        <button
                            type="button"
                            onClick={handleDeleteChat}
                            disabled={deletingChat}
                            className="text-coral font-medium hover:underline disabled:opacity-60"
                        >
                            {deletingChat ? t("chat.deleting") : t("chat.confirmDelete")}
                        </button>
                        <button type="button" onClick={() => setConfirmingDelete(false)} className="text-ash hover:text-ink">
                            {t("common.cancel")}
                        </button>
                    </div>
                )}
            </div>

            {searchOpen && (
                <MessageSearch conversationId={id} onJumpTo={jumpToMessage} onClose={() => setSearchOpen(false)} />
            )}

            <div className="relative flex-1 min-h-0 flex flex-col">
            <div
                ref={listRef}
                onScroll={handleListScroll}
                className={`flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-3 pb-4 rounded-lg transition-colors ${wallpaper.className}`}
                style={wallpaper.style || undefined}
            >
                {messages.length === 0 && (
                    loadFailed ? (
                        // Phase 8 sub-phase 3: a failed history fetch previously
                        // rendered identically to a brand-new, empty conversation
                        // (see loadFailed above) - this gets its own coral-toned
                        // state with a retry, consistent with ErrorState elsewhere
                        // in the app, rather than looking like nothing was ever said.
                        <div className="flex flex-col items-center justify-center text-center px-6 py-16" role="alert">
                            <div className="w-14 h-14 rounded-full bg-coral/10 flex items-center justify-center mb-3" aria-hidden="true">
                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-6 h-6 text-coral">
                                    <circle cx="12" cy="12" r="9" />
                                    <path d="M12 8v5" />
                                    <path d="M12 16h.01" />
                                </svg>
                            </div>
                            <p className="text-sm text-ink font-medium mb-3">{t("chat.loadError")}</p>
                            <button type="button" onClick={loadMessages} className="text-xs font-medium text-teal hover:underline">
                                Try again
                            </button>
                        </div>
                    ) : (
                        // Genuinely empty (new) conversation - the violet-azure
                        // gradient badge echoes the "mine" bubble/send-button
                        // branding from sub-phases 1-2 instead of a flat neutral
                        // circle, so this reads as an on-brand invitation to say
                        // something rather than a generic "nothing here" notice.
                        <div className="flex flex-col items-center justify-center text-center px-6 py-16" role="status">
                            <div
                                className="w-14 h-14 rounded-full flex items-center justify-center mb-3"
                                style={{
                                    background: "linear-gradient(135deg, #7C3AED 0%, #1D4ED8 100%)",
                                    boxShadow: "0 6px 20px -4px rgba(124,58,237,0.35)"
                                }}
                                aria-hidden="true"
                            >
                                <ChatIcon className="w-6 h-6 text-frost" />
                            </div>
                            <p className="text-sm text-ash">{t("chat.noMessages")}</p>
                        </div>
                    )
                )}

                {messages.map((m, i) => {
                    const showDateSeparator = i === 0 || !isSameDay(m.created_at, messages[i - 1].created_at);
                    return (
                        <Fragment key={m.id}>
                            {showDateSeparator && <DateSeparator label={dateSeparatorLabel(m.created_at)} />}
                            {m.id === firstUnreadId && <UnreadDivider count={unreadAtOpen} />}
                            <MessageBubble
                                message={m}
                                mine={m.sender_id === user.id}
                                viewerId={user.id}
                                highlighted={highlightedId === m.id}
                                onReact={handleReact}
                                onRemoveReaction={handleRemoveReaction}
                                onDeleteMessage={handleDeleteMessage}
                                onOpenLightbox={setLightboxSrc}
                                onReply={handleReply}
                                onRetry={handleRetry}
                                onDiscard={handleDiscard}
                                onJumpToReply={jumpToMessage}
                            />
                            {!m.is_deleted && quotes.filter((q) => q.message_id === m.id).map((q) => (
                                <QuoteCard
                                    key={q.id}
                                    quote={q}
                                    userId={user.id}
                                    busy={quoteBusy}
                                    onAccept={(quote) => respondToQuote(quote, "accept")}
                                    onDecline={(quote) => respondToQuote(quote, "decline")}
                                    onWithdraw={(quote) => respondToQuote(quote, "withdraw")}
                                />
                            ))}
                        </Fragment>
                    );
                })}

                {otherTyping && <TypingIndicator />}

                <div ref={bottomRef} />
            </div>
            {newBelow > 0 && (
                <button
                    type="button"
                    onClick={scrollToNewest}
                    className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-teal text-white text-xs font-semibold px-4 py-2 shadow-lg"
                >
                    ↓ {t("chat.newMessagesBelow", { count: newBelow })}
                </button>
            )}
            </div>

            {error && <p role="alert" className="text-coral text-sm mb-2">{error}</p>}

            {/* Phase 8 sub-phase 2 (input bar & attachments, premium dark/glassy
                direction): the attachment preview and composer both move onto
                the same frosted-glass surface as sub-phase 1's bubbles
                (glass-strong, already used elsewhere in the app), rather than
                a plain bordered box and a bare top border. */}
            {user?.role === "seller" && (
                <div className="flex gap-2 overflow-x-auto pb-2 -mx-1 px-1" role="group" aria-label={t("chat.quickReply.label")}>
                    {QUICK_REPLIES.map((text) => (
                        <button
                            key={text}
                            type="button"
                            onClick={() => insertQuickReply(text)}
                            className="shrink-0 text-xs border border-line rounded-full px-3 py-1.5 bg-paper hover:border-ink transition-colors"
                        >
                            {text}
                        </button>
                    ))}
                </div>
            )}

            {replyingTo && (
                <div className="flex items-center gap-2 glass-strong rounded-2xl px-3 py-2 mb-2 border-l-4 border-teal" data-testid="reply-bar">
                    <span className="min-w-0 flex-1 text-xs">
                        <span className="block font-semibold text-teal">
                            {t("chat.replyingTo", { name: replyingTo.sender_id === user.id ? t("chat.you") : t("chat.replyOther") })}
                        </span>
                        <span className="block text-ash truncate">
                            {replyingTo.message || (replyingTo.attachment_type === "image" ? t("chat.replyPhoto") : t("chat.replyFile"))}
                        </span>
                    </span>
                    <button
                        type="button"
                        onClick={() => setReplyingTo(null)}
                        className="text-ash hover:text-coral text-sm px-2 py-1"
                        aria-label={t("chat.cancelReply")}
                    >
                        ✕
                    </button>
                </div>
            )}

            {canQuote && user?.role === "seller" && (quoteFormOpen ? (
                <QuoteForm
                    conversationId={id}
                    onSent={() => { setQuoteFormOpen(false); reloadQuotes(); }}
                    onClose={() => setQuoteFormOpen(false)}
                />
            ) : (
                <button
                    type="button"
                    onClick={() => setQuoteFormOpen(true)}
                    className="self-start mb-2 text-xs font-semibold border border-teal text-teal rounded-full px-3 py-1.5 focus-ring"
                >
                    + {t("quote.send")}
                </button>
            ))}

            <AttachmentPreview file={attachmentFile} onRemove={() => setAttachmentFile(null)} />

            <form
                onSubmit={handleSend}
                className="flex items-end gap-2 glass-strong rounded-3xl pl-2 pr-2 py-2 mb-[env(safe-area-inset-bottom)]"
            >
                <input
                    ref={fileInputRef}
                    type="file"
                    onChange={handleFileSelect}
                    className="hidden"
                    accept="image/*,video/*,audio/*,application/pdf,.doc,.docx,.xls,.xlsx,.txt"
                />
                <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="shrink-0 w-10 h-10 flex items-center justify-center rounded-full bg-paper border border-line/60 text-ash shadow-btn-icon-rest transition-all duration-150 ease-out hover:text-ink hover:-translate-y-0.5 hover:shadow-btn-icon-hover active:translate-y-0 active:shadow-btn-icon-active"
                    aria-label="Attach a file"
                >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                        <path
                            d="M21 11.5V7a4 4 0 0 0-4-4h-1a4 4 0 0 0-4 4v10a3 3 0 0 0 3 3 3 3 0 0 0 3-3V8"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                        />
                    </svg>
                </button>
                <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleFileSelect}
                    className="hidden"
                />
                <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="shrink-0 w-10 h-10 flex items-center justify-center rounded-full bg-paper border border-line/60 text-ash hover:text-ink transition-colors"
                    aria-label={t("chat.camera")}
                >
                    <ImageIcon className="w-[18px] h-[18px]" />
                </button>
                {recording ? (
                    <div className="flex-1 min-w-0 flex items-center gap-2 px-2 py-2" role="status">
                        <span className="w-2.5 h-2.5 rounded-full bg-coral animate-pulse" />
                        <span className="text-sm font-mono">{Math.floor(recordSeconds / 60)}:{String(recordSeconds % 60).padStart(2, "0")}</span>
                        <button type="button" onClick={() => finishRecording(true)} className="text-xs text-ash hover:text-coral ml-auto">
                            {t("common.cancel")}
                        </button>
                        <button type="button" onClick={() => finishRecording(false)} className="text-xs font-semibold text-teal">
                            {t("chat.voice.stop")}
                        </button>
                    </div>
                ) : (
                    <button
                        type="button"
                        onClick={startRecording}
                        className="shrink-0 w-10 h-10 flex items-center justify-center rounded-full bg-paper border border-line/60 text-ash hover:text-ink transition-colors"
                        aria-label={t("chat.voice.record")}
                    >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                            <rect x="9" y="3" width="6" height="11" rx="3" />
                            <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                        </svg>
                    </button>
                )}
                <textarea
                    ref={composerRef}
                    value={draft}
                    onChange={handleDraftChange}
                    onKeyDown={handleComposerKeyDown}
                    onBlur={stopTypingNow}
                    rows={1}
                    placeholder={t("chat.composerPlaceholder")}
                    aria-label={t("chat.composerPlaceholder")}
                    className="flex-1 min-w-0 bg-transparent rounded-2xl px-2 py-2 text-base focus-ring resize-none max-h-32 leading-snug"
                />
                {/* Custom send button rather than the shared <Button> - this
                    should read as part of the chat surface (violet-azure
                    gradient matching the "mine" bubble/glow), not the
                    warm/mango purchase-CTA color <Button> uses everywhere
                    else, and <Button> is shared across 45+ places so isn't
                    touched here. */}
                <button
                    type="submit"
                    disabled={!draft.trim() && !attachmentFile}
                    aria-label={t("chat.send")}
                    className="shrink-0 w-10 h-10 flex items-center justify-center rounded-full text-frost transition-all duration-150 ease-out hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-40 disabled:pointer-events-none"
                    style={{
                        background: "linear-gradient(135deg, #7C3AED 0%, #1D4ED8 100%)",
                        boxShadow: "0 6px 20px -4px rgba(124,58,237,0.4), inset 0 1px 0 rgba(255,255,255,0.12)"
                    }}
                >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                            <path d="M4 12h15.5M13 5.5 20 12l-7 6.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                </button>
            </form>

            <ImageLightbox src={lightboxSrc} onClose={() => setLightboxSrc(null)} />
        </div>
    );
}
