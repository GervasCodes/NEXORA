// Phase 0 (production hardening): one shared, visibility-aware poll per data
// source, instead of one timer per component instance.
//
// Why: the header mounts <NotificationBell /> twice (desktop nav and mobile
// bar) and the unread-messages badge polls too, so a single open tab sent
// pairs of identical requests a second apart, and every extra tab doubled it.
// Each request holds a database connection on a server whose queries take
// ~220 ms each, so this was a real part of the pool saturation in the logs.
//
// What this does:
//  - ONE timer and ONE in-flight request per key in a tab, however many
//    components subscribe (late subscribers get the last value at once).
//  - Polls only while the tab is visible; a hidden tab makes no requests, and
//    refreshes as soon as it becomes visible again if the value is stale.
//  - Shares results between tabs of the same browser over BroadcastChannel,
//    so a second open tab reuses the first one's answer instead of asking again.
//  - The interval can be a function, so it can slow down while a socket push
//    channel is connected (the poll is then only a safety net).
//  - Errors are silent: a missed tick is not worth a toast.
//
// Keys should include the signed-in user's id so one account's value is never
// handed to another account in a shared browser.

const registry = new Map();

const isHidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";

const openChannel = (key) => {
    if (typeof BroadcastChannel === "undefined") return null;
    try {
        return new BroadcastChannel(`nexora-poll:${key}`);
    } catch {
        return null;
    }
};

function createPoller({ key, fetcher, intervalMs, now = () => Date.now() }) {
    const subscribers = new Set();
    let timer = null;
    let channel = null;
    let lastValue;
    let hasValue = false;
    let lastFetchAt = 0;
    let inflight = null;

    const interval = () => {
        const value = typeof intervalMs === "function" ? intervalMs() : intervalMs;
        return Number.isFinite(value) && value > 0 ? value : 45000;
    };

    const publish = (value, at) => {
        lastValue = value;
        hasValue = true;
        lastFetchAt = at;
        subscribers.forEach((fn) => fn(value));
    };

    const fetchNow = () => {
        if (inflight) return inflight;
        inflight = Promise.resolve()
            .then(fetcher)
            .then((value) => {
                const at = now();
                publish(value, at);
                try {
                    channel?.postMessage({ value, at });
                } catch {
                    // channel closed - ignore
                }
                return value;
            })
            .catch(() => undefined)
            .finally(() => {
                inflight = null;
            });
        return inflight;
    };

    const isFresh = (maxAgeMs) => hasValue && now() - lastFetchAt < maxAgeMs;

    const schedule = () => {
        clearTimeout(timer);
        timer = null;
        if (subscribers.size === 0) return;
        timer = setTimeout(() => {
            // Hidden tab: no request. The visibility handler refreshes later.
            // Fresh value (another tab just asked): reuse it.
            if (!isHidden() && !isFresh(interval() * 0.8)) fetchNow();
            schedule();
        }, interval());
    };

    const onVisibility = () => {
        if (isHidden() || subscribers.size === 0) return;
        // Back in view: refresh only if what we have is older than ~15 s.
        if (!isFresh(Math.min(interval(), 15000))) fetchNow();
    };

    const start = () => {
        channel = openChannel(key);
        if (channel) {
            channel.onmessage = (event) => {
                const message = event?.data;
                if (!message || !("value" in message)) return;
                publish(message.value, message.at || now());
            };
        }
        if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisibility);
    };

    const stop = () => {
        clearTimeout(timer);
        timer = null;
        if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisibility);
        try {
            channel?.close();
        } catch {
            // already closed
        }
        channel = null;
        // Never hand this value to whoever subscribes next (another account).
        hasValue = false;
        lastValue = undefined;
        registry.delete(key);
    };

    return {
        subscribe(onValue) {
            const first = subscribers.size === 0;
            subscribers.add(onValue);
            if (first) start();

            if (hasValue) onValue(lastValue);
            // Fetch unless a recent value (ours or another tab's) is good enough.
            if (!isHidden() && !isFresh(interval() * 0.5)) fetchNow();
            if (first) schedule();

            return () => {
                subscribers.delete(onValue);
                if (subscribers.size === 0) stop();
            };
        },
        // Force a fetch now (after the user's own action).
        refresh: () => fetchNow(),
        // Used by components after a local change (for example mark all read).
        setValue(value) {
            publish(value, now());
            try {
                channel?.postMessage({ value, at: now() });
            } catch {
                // ignore
            }
        }
    };
}

// Returns the shared poller for `key`, creating it on first use. A later call
// with the same key reuses the existing one (its fetcher and interval stay).
export function getSharedPoller(options) {
    let poller = registry.get(options.key);
    if (!poller) {
        poller = createPoller(options);
        registry.set(options.key, poller);
    }
    return poller;
}

// Test helper.
export function _resetSharedPollers() {
    registry.clear();
}
