const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");
const cookie = require("cookie");

const chatService = require("../modules/chat/chat.service");
const authRepository = require("../modules/auth/auth.repository");

let io = null;

// ---- Presence tracking (admin "active users now" view, Phase 4) ---------
// A plain in-process Map, not a DB column: online/offline is a fact about
// THIS server instance's live socket connections, true only for as long
// as they stay open - persisting it would just be a second, immediately
// stale copy of what's already true here. userId -> Set<socketId>, not a
// single socket id, because one account can have several sockets open at
// once (two browser tabs, phone + laptop) - it only leaves "online" once
// every one of them has disconnected, not on the first tab closed.
const onlineUserSockets = new Map();

const markOnline = (userId, socketId) => {
    if (!onlineUserSockets.has(userId)) onlineUserSockets.set(userId, new Set());
    onlineUserSockets.get(userId).add(socketId);
};

const markOffline = (userId, socketId) => {
    const sockets = onlineUserSockets.get(userId);
    if (!sockets) return;
    sockets.delete(socketId);
    if (sockets.size === 0) onlineUserSockets.delete(userId);
};

// Read side, used by admin.service.js#listUsers to annotate each row with
// is_online without adding a dedicated endpoint - the presence set is
// small (one entry per currently-connected account) and cheap to check.
exports.isUserOnline = (userId) => onlineUserSockets.has(Number(userId));
exports.getOnlineUserIds = () => [...onlineUserSockets.keys()];
exports.getOnlineCount = () => onlineUserSockets.size;

// Shift-persistence fix  a page refresh always fires the
// socket's "disconnect" event before the new page's socket reconnects -
// treating that the same as the agent actually going offline (closing
// the tab, losing signal) meant is_online got flipped back to false in
// the database within milliseconds of every refresh, even though the
// frontend had correctly persisted "online" via PUT /delivery/online
// moments earlier. Give a short grace period: on disconnect, schedule
// the offline flip instead of applying it immediately, and cancel that
// timer if the same agent's socket reconnects before it fires (which a
// refresh does almost instantly). An explicit "go offline" action
// (agent:offline, or PUT /delivery/online with isOnline:false) is
// intentional and still takes effect immediately - only the passive
// "the socket died" signal gets debounced.
const DISCONNECT_GRACE_MS = 12000;
const pendingOfflineTimers = new Map(); // agentId -> Timeout

const cancelPendingOffline = (agentId) => {
    const timer = pendingOfflineTimers.get(agentId);
    if (timer) {
        clearTimeout(timer);
        pendingOfflineTimers.delete(agentId);
    }
};

// Other modules (chat.service) call this to broadcast a saved message
// to everyone currently in that conversation's room.
exports.emitNewMessage = (conversationId, payload) => {
    if (!io) return;
    io.to(`conversation:${conversationId}`).emit("new_message", payload);
};

// Broadcasts a "delete-for-everyone" tombstone to a conversation's room -
// see chat.service.js's deleteMessage. This was missing entirely until
// now, so a deletion never reached the other participant live; they'd
// only see it after reloading the thread (findMessages already filters/
// tombstones is_deleted rows server-side either way, so nothing was ever
// shown that shouldn't have been - this only fixes the *live* update).
exports.emitMessageDeleted = (conversationId, payload) => {
    if (!io) return;
    io.to(`conversation:${conversationId}`).emit("message_deleted", payload);
};

// Phase 4: lets the sender's open thread flip their sent bubbles from
// "delivered" to "read" live, without waiting for a page refresh.
exports.emitMessagesRead = (conversationId, payload) => {
    if (!io) return;
    io.to(`conversation:${conversationId}`).emit("messages_read", payload);
};

// Phase 4: broadcasts the full up-to-date reaction list for one message
// whenever anyone adds/removes a reaction, so every open thread stays in
// sync (rather than each client guessing at the delta).
exports.emitReactionUpdated = (conversationId, payload) => {
    if (!io) return;
    io.to(`conversation:${conversationId}`).emit("reaction_updated", payload);
};

// Every authenticated socket auto-joins `user:{id}` on connect (see below),
// so any backend module can push an event straight to one person without
// needing to know their socket id — used for delivery offers, assignment
// notices, etc.
exports.emitToUser = (userId, event, payload) => {
    if (!io) return;
    io.to(`user:${userId}`).emit(event, payload);

};

// Every connected delivery agent (joined on connect below). Used to tell
// agents the shared "available for pickup" pool changed, so their list
// can refresh without polling.
exports.emitToAgents = (event, payload) => {
    if (!io) return;
    io.to("agents").emit(event, payload);
};

exports.emitToAdmins = (event, payload) => {
    if (!io) return;
    io.to("admins").emit(event, payload);
};

// Broadcasts to every currently-connected socket, regardless of role or
// room membership. Used for department maintenance enter/exit
// notifications (see category.service.js#notifyMaintenanceChange) - any
// shopper anywhere in the app should see the toast, not just whoever
// happens to be viewing that department right now.
exports.emitToAll = (event, payload) => {
    if (!io) return;
    io.emit(event, payload);
};

// Buyer's tracking page joins `order:{orderId}` to receive the assigned
// agent's live position as it streams in.
exports.emitToOrder = (orderId, event, payload) => {
    if (!io) return;
    io.to(`order:${orderId}`).emit(event, payload);
};

// Round 6 Phase 3 (Socket.IO re-authorization gap, security checklist
// #9). The io.use handshake middleware above already re-checks
// is_active/token_version fresh from the DB, so it correctly rejects a
// NEW connection attempt from a suspended/deleted account or a token
// made stale by a password/permission change - but that check only
// runs at handshake time. A socket that was already open when one of
// those happens stays open and keeps its room memberships (`user:*`,
// `conversation:*`, `order:*`, `admins`) for the rest of its 7-day
// token life, since nothing was watching for the change mid-session.
//
// Call this right after any DB write that sets is_active = FALSE or
// bumps token_version for a user (suspend, soft/permanent delete,
// password change, admin-level change/revoke - see each call site).
// disconnectSockets(true) both removes every room membership AND
// closes the underlying connection, so a legitimate client reconnects
// on its own and goes through the handshake check again - at which
// point it's correctly rejected if the account is genuinely no longer
// valid, or reconnects normally if this was, say, a password change on
// the same device that's about to get a fresh token anyway.
exports.disconnectUser = (userId) => {
    if (!io) return;
    io.in(`user:${userId}`).disconnectSockets(true);
};



exports.init = (httpServer) => {
    const corsOrigins = process.env.CORS_ORIGIN
        ? process.env.CORS_ORIGIN.split(",").map((origin) => origin.trim())
        : "*";

    io = new Server(httpServer, {
        cors: { origin: corsOrigins, credentials: true },
        // Detect a dead connection (agent's phone losing signal, a phone
        // going to sleep, etc.) within ~25s instead of socket.io's default
        // ~45s, so a stale "still tracking" state on the buyer's page
        // doesn't linger too long before disconnect/reconnect logic takes
        // over. Reconnection itself is entirely client-driven - see
        // SocketContext.jsx's `io(...)` options - the server just needs
        // to notice a dead socket and free its room memberships promptly.
        pingInterval: 15000,
        pingTimeout: 10000
    });

    // Authenticate the socket using the same JWT used for REST requests.
    //
    // (Security Hardening). This used to stop at "is the
    // signature valid" - unlike auth.middleware.js on the REST side,
    // which also re-checks is_active/suspension/token_version fresh from
    // the database on every request (see that file's comments). A
    // signature-valid JWT for a since-suspended/deleted account, or one
    // issued before a password change bumped token_version, would still
    // open a socket connection and could join `conversation:*`/
    // `order:*`/`user:*`/`admins` rooms indefinitely for the rest of the
    // token's 7-day life - flagged as an unverified gap in
    // docs/SECURITY_REVIEW_CHECKLIST.md #9 ("Socket.IO channel
    // authorization ... wasn't re-verified"). This mirrors
    // auth.middleware.js's checks exactly, using the same repository
    // function, so a suspended/deleted account or a stale (pre-password-
    // change) token is rejected at the handshake the same way it would
    // be on any REST request.
    io.use(async (socket, next) => {
        try {
            // (Testing & Session Hardening): the frontend no
            // longer has JS-readable access to the session token (it's
            // an httpOnly cookie now - see sessionCookie.js), so it can't
            // keep passing it via `auth: { token }` the way it used to.
            // The cookie is still sent automatically on the socket
            // handshake's initial HTTP request (same mechanism as any
            // other same-origin XHR/fetch) as long as the client connects
            // with `withCredentials: true` and CORS allows credentials
            // for this origin - both already true here (see app.js).
            // `auth.token` is kept as a fallback for any non-browser
            // socket client that still authenticates the old way.
            let token = socket.handshake.auth?.token;
            if (!token && socket.handshake.headers.cookie) {
                const cookies = cookie.parse(socket.handshake.headers.cookie);
                token = cookies.nexora_session;
            }

            if (!token) {
                return next(new Error("No token provided"));
            }

            const decoded = jwt.verify(token, process.env.JWT_SECRET);

            // Short-lived pre-auth/reauth tokens (see auth.middleware.js)
            // are never valid as a general session token, socket or
            // otherwise.
            if (decoded.typ) {
                return next(new Error("Invalid or expired token"));
            }

            const status = await authRepository.findAccountStatusById(decoded.id);

            if (!status || !status.is_active) {
                return next(new Error("Account is not active"));
            }

            if ((decoded.tv || 0) !== (status.token_version || 0)) {
                return next(new Error("Invalid or expired token"));
            }

            if (status.age_verified_at === null) {
                return next(new Error("Age verification required"));
            }

            socket.user = decoded;
            next();

        } catch (error) {
            next(new Error("Invalid or expired token"));
        }
    });

    io.on("connection", (socket) => {
        // Personal room — lets any module message this exact user.
        socket.join(`user:${socket.user.id}`);

        // Presence: every role, not just delivery agents (see
        // DISCONNECT_GRACE_MS's debounced offline handling below, which
        // stays delivery-agent-only and unrelated to this). No grace
        // period here deliberately - "online now" is meant to reflect the
        // literal current socket state, not a smoothed/debounced view of
        // it, and a brief flicker across a page refresh is an acceptable
        // trade-off for a metric nothing else (matching/payouts/offers)
        // depends on.
        markOnline(socket.user.id, socket.id);

        socket.on("disconnect", () => {
            markOffline(socket.user.id, socket.id);
        });

        // A delivery agent reconnecting (page refresh, brief network
        // blip, new tab) cancels any pending "mark offline" scheduled by
        // a previous socket's disconnect - see DISCONNECT_GRACE_MS above.
        // This alone doesn't re-mark them online (a genuinely new session
        // - e.g. after actually closing the app and reopening later, past
        // the grace period - still starts from whatever is_online
        // currently is; the frontend's mount-time GET /delivery/online
        // plus its own goOnline() call is what re-establishes "online"
        // for that case).
        if (socket.user.role === "delivery_agent") {
            cancelPendingOffline(socket.user.id);
            socket.join("agents");
        }

// Join shared admin room
if (
    socket.user.role === "admin" ||
    socket.user.role === "super_admin"
) {
    socket.join("admins");
}


        socket.on("join_conversation", async (conversationId) => {
            try {
                // Only let participants join the room for a conversation
                await chatService.assertParticipant(conversationId, socket.user.id);
                socket.join(`conversation:${conversationId}`);
            } catch (error) {
                socket.emit("error_message", error.message);
            }
        });

        socket.on("leave_conversation", (conversationId) => {
            socket.leave(`conversation:${conversationId}`);
        });

        // Typing indicator. Purely ephemeral - never touches the
        // database, just relayed to whoever else is in the room right
        // now. The client is responsible for debouncing "start" while the
        // user types and firing "stop" on blur/send/idle timeout; the
        // server trusts that and just forwards it, since a stale
        // indicator only costs a few extra seconds of "typing…" on the
        // other end, not a correctness issue worth guarding server-side.
        socket.on("typing_start", async (conversationId) => {
            try {
                await chatService.assertParticipant(conversationId, socket.user.id);
                socket.to(`conversation:${conversationId}`).emit("typing", {
                    conversation_id: Number(conversationId),
                    user_id: socket.user.id,
                    is_typing: true
                });
            } catch (error) {
                // Not a participant (or conversation gone) - silently ignore,
                // this is a best-effort UX signal, not worth an error toast.
            }
        });

        socket.on("typing_stop", (conversationId) => {
            socket.to(`conversation:${conversationId}`).emit("typing", {
                conversation_id: Number(conversationId),
                user_id: socket.user.id,
                is_typing: false
            });
        });

        socket.on("send_message", async ({ conversationId, message }) => {
            try {
                const saved = await chatService.sendMessage(
                    conversationId,
                    socket.user.id,
                    message
                );
                io.to(`conversation:${conversationId}`).emit("new_message", saved);
            } catch (error) {
                socket.emit("error_message", error.message);
            }
        });

        // ---- Live delivery tracking ----------------------------------------

        // Buyer opens the order-tracking page -> joins this order's room to
        // receive the assigned agent's position as it updates.
        socket.on("join_order_tracking", async (orderId) => {
            try {
                const deliveryService = require("../modules/delivery/delivery.service");
                await deliveryService.assertCanTrackOrder(orderId, socket.user.id);
                socket.join(`order:${orderId}`);

                // Send whatever position we already have straight away -
                // otherwise a tab opened after the agent's last location
                // tick would show an empty map until the next one arrives,
                // which for a slow-moving agent could be many seconds.
                const lastKnown = await deliveryService.getLastKnownAgentPosition(orderId);
                if (lastKnown) {
                    socket.emit("agent:position", { orderId, ...lastKnown });
                }
            } catch (error) {
                socket.emit("error_message", error.message);
            }
        });

        socket.on("leave_order_tracking", (orderId) => {
            socket.leave(`order:${orderId}`);
        });

        // Agent goes on/off shift.
        socket.on("agent:online", async () => {
            if (socket.user.role !== "delivery_agent") return;
            cancelPendingOffline(socket.user.id);
            const deliveryService = require("../modules/delivery/delivery.service");
            await deliveryService.setAgentOnline(socket.user.id, true);
        });

        socket.on("agent:offline", async () => {
            if (socket.user.role !== "delivery_agent") return;
            // Explicit, intentional action - takes effect immediately,
            // no grace period (unlike the passive disconnect handler
            // below).
            cancelPendingOffline(socket.user.id);
            const deliveryService = require("../modules/delivery/delivery.service");
            await deliveryService.setAgentOnline(socket.user.id, false);
        });

        // Agent's app pings its position every few seconds while on shift.
        // Forwarded straight into any order room(s) they're currently
        // assigned to, so the buyer's map updates live.
        //
        // UpdateAgentLocation now also returns a fresh
        // road-routing distance-remaining/ETA for each order (computed
        // from this new position to that order's destination), so the
        // tracking widget/page can show an up-to-date ETA on every tick
        // without recomputing a straight-line estimate client-side.
        socket.on("agent:location", async ({ lat, lng }) => {
            if (socket.user.role !== "delivery_agent") return;
            try {
                const deliveryService = require("../modules/delivery/delivery.service");
                const updates = await deliveryService.updateAgentLocation(
                    socket.user.id,
                    lat,
                    lng
                );
                const timestamp = Date.now();
                updates.forEach(({ orderId, distance_remaining_km, eta_minutes, routing_provider, degraded }) => {
                    io.to(`order:${orderId}`).emit("agent:position", {
                        orderId,
                        lat,
                        lng,
                        timestamp,
                        distance_remaining_km,
                        eta_minutes,
                        routing_provider,
                        degraded
                    });
                });

                // Dispatch dashboard shows every online agent's
                // live position on one admin-only feed, independent of
                // whichever order room(s) they're currently attached to
                // (an idle-but-online agent has none, but should still
                // move on the dispatch map).
                io.to("admins").emit("dispatch:agent_position", {
                    agentId: socket.user.id,
                    lat,
                    lng,
                    timestamp
                });
            } catch (error) {
                socket.emit("error_message", error.message);
            }
        });

        // Phase 5 (map showing users) - buyer/seller's app pings its
        // position periodically while the account has location sharing
        // on (opt-out per PHASE1_DECISIONS.md #4's override, so this
        // fires for most buyers/sellers by default, not just ones who
        // explicitly enabled anything). accountService.updateLocation
        // does the actual opt-out/role gating as one guarded UPDATE
        // (see account.repository.js) and reports back whether it
        // stuck - only then is the new position broadcast, so a ping
        // that arrives just after the account opted out (or from a
        // role this was never meant for) is silently dropped rather
        // than momentarily flashing onto the admin map.
        socket.on("user:location", async ({ lat, lng }) => {
            if (!["buyer", "seller"].includes(socket.user.role)) return;
            try {
                const accountService = require("../modules/account/account.service");
                const recorded = await accountService.updateLocation(socket.user.id, lat, lng);
                if (recorded) {
                    io.to("admins").emit("map:user_position", {
                        userId: socket.user.id,
                        role: socket.user.role,
                        lat,
                        lng,
                        timestamp: Date.now()
                    });
                }
            } catch (error) {
                socket.emit("error_message", error.message);
            }
        });

        // Agent responds to a nearest-agent offer pushed via emitToUser above.
        socket.on("delivery:offer:respond", async ({ offerId, accept }) => {
            if (socket.user.role !== "delivery_agent") return;
            try {
                const deliveryService = require("../modules/delivery/delivery.service");
                if (accept) {
                    await deliveryService.acceptOffer(offerId, socket.user.id);
                } else {
                    await deliveryService.declineOffer(offerId, socket.user.id);
                }
            } catch (error) {
                socket.emit("error_message", error.message);
            }
        });

        socket.on("disconnect", async () => {
            if (socket.user.role !== "delivery_agent") return;
            // Debounced, not immediate: a page refresh fires this exact
            // event too, and the new page's socket will normally
            // reconnect and cancel this timer within a second or two -
            // see cancelPendingOffline above. Only a socket that stays
            // disconnected for the full grace period (tab actually
            // closed, signal actually lost) results in is_online really
            // flipping to false, so stale offers don't get routed to
            // someone who's genuinely gone.
            cancelPendingOffline(socket.user.id);
            const timer = setTimeout(async () => {
                pendingOfflineTimers.delete(socket.user.id);
                const deliveryService = require("../modules/delivery/delivery.service");
                await deliveryService.setAgentOnline(socket.user.id, false).catch(() => {});
            }, DISCONNECT_GRACE_MS);
            pendingOfflineTimers.set(socket.user.id, timer);
        });
    });

    return io;
};
