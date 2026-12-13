// Phase 0: short-lived cache of the account status row that auth.middleware.js
// re-reads on every authenticated request. TTL is intentionally tiny (default
// 5 s): the middleware reads from the database so that suspension, deletion,
// demotion and password change take effect immediately, and this keeps that
// property to within a few seconds while removing ~one 220 ms round trip from
// each request. Writers that change those columns call invalidate().
const { createMemoryTtlCache } = require("../../utils/memoryTtlCache");

const ttlMs = (() => {
    const parsed = parseInt(process.env.AUTH_STATUS_CACHE_TTL_MS, 10);
    // 0 disables the cache entirely.
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : 5000;
})();

const cache = createMemoryTtlCache({ ttlMs: ttlMs || 1 });
const key = (id) => `u:${id}`;

exports.get = (id, fetchFn) => (ttlMs === 0 ? fetchFn() : cache.getOrFetch(key(id), fetchFn));

exports.invalidate = (id) => {
    if (id !== undefined && id !== null) cache.invalidate(key(id));
};

// After the middleware fires touchLastActive, remember that in the cached row.
exports.markTouched = (id) => {
    cache.invalidate(key(id));
};

exports.clear = () => cache.clear();
