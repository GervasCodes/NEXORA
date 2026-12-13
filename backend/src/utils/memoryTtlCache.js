/**
 * memoryTtlCache.js (Phase 0, production hardening).
 *
 * A tiny in-process TTL cache for values that are read on EVERY request but
 * change rarely (the account status row the auth middleware reads, a user's
 * unread-notification count). Production logs showed ~220 ms per database
 * round trip, so an uncached auth check alone costs a fifth of a second on
 * every authenticated call and holds a pooled connection while it waits.
 *
 * Why in-process and not Redis: a Redis round trip can be as slow as the
 * database one, and the point here is to remove the wait entirely.
 *
 * Trade-off (documented in docs/operations/): with more than one backend
 * instance, invalidate() only clears the instance that handled the write, so
 * other instances serve the old value for at most `ttlMs`. Keep TTLs short.
 *
 * Disabled when NODE_ENV=test unless MEMORY_CACHE_IN_TESTS=true, so unit tests
 * that mock a repository with different values for the same id stay correct.
 */

const enabled = () => process.env.NODE_ENV !== "test" || process.env.MEMORY_CACHE_IN_TESTS === "true";

exports.createMemoryTtlCache = ({ ttlMs, maxEntries = 5000, now = () => Date.now() } = {}) => {
    const store = new Map();
    // Requests for the same key that arrive while one is already fetching share
    // that fetch instead of each taking a connection (the 13-calls-at-once home
    // page load otherwise runs the same auth query several times in parallel).
    const inflight = new Map();

    const evictIfFull = () => {
        while (store.size >= maxEntries) {
            const oldest = store.keys().next().value;
            store.delete(oldest);
        }
    };

    const get = (key) => {
        const hit = store.get(key);
        if (!hit) return undefined;
        if (hit.expiresAt <= now()) {
            store.delete(key);
            return undefined;
        }
        return hit.value;
    };

    const set = (key, value, ttlOverrideMs) => {
        evictIfFull();
        store.set(key, { value, expiresAt: now() + (ttlOverrideMs > 0 ? ttlOverrideMs : ttlMs) });
    };

    const invalidate = (key) => {
        store.delete(key);
        inflight.delete(key);
    };

    // fetchFn errors are never cached. An undefined/null result (for example an
    // account that does not exist) is cached too, but only briefly, same TTL.
    // options.ttlFor(result) may return a per-result TTL in ms (for example a
    // long TTL for a good answer and a short one for a failure).
    const getOrFetch = async (key, fetchFn, options = {}) => {
        if (!enabled()) return fetchFn();

        const cached = get(key);
        if (cached !== undefined) return cached.v;

        if (inflight.has(key)) return inflight.get(key);

        const pending = (async () => {
            try {
                const value = await fetchFn();
                // Wrapped so a legitimate `undefined` result is distinguishable
                // from "not in cache".
                set(key, { v: value }, options.ttlFor ? options.ttlFor(value) : undefined);
                return value;
            } finally {
                inflight.delete(key);
            }
        })();
        inflight.set(key, pending);
        return pending;
    };

    return { getOrFetch, invalidate, clear: () => { store.clear(); inflight.clear(); }, size: () => store.size };
};
