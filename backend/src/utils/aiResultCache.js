/**
 * aiResultCache.js (Phase 0, production hardening).
 *
 * The "explain" AI features (recommendation reasons, admin forecast and
 * personalization commentary) used to call the model on every page load
 * (about 1 to 1.8 s each, and tokens spent each time). This caches the
 * model's answer so the model is called at most once per distinct input per
 * day (or per few hours for admin figures that move during the day).
 *
 * Layers: in-process first (no network at all), then Redis when configured
 * (shared across instances and restarts). Only a usable answer is cached for
 * the full TTL. A fallback (provider down, spend cap reached) is remembered
 * for one minute in-process, so a failing provider or a reached cap is not
 * hammered, and the spend-guard queries are not re-run on every load, while
 * recovery is still quick.
 *
 * The caller's own data (product list, totals) is always read fresh; only the
 * model's wording is cached, and `extra` makes the key change when the facts
 * the wording was based on change.
 */
const crypto = require("crypto");
const { createMemoryTtlCache } = require("./memoryTtlCache");
const cache = require("./cache");
const { todayInTz } = require("./dateTz");

const FAILURE_TTL_MS = 60 * 1000;
const memory = createMemoryTtlCache({ ttlMs: 24 * 3600 * 1000, maxEntries: 2000 });

const hash = (value) => crypto.createHash("sha1").update(String(value ?? "")).digest("hex").slice(0, 16);

const isUsable = (result) => Boolean(result && result.text);

// feature: AI feature name, scope: user id or "global"/vertical, extra: any
// string describing the facts the answer depends on, ttlSeconds: how long a
// good answer is reused, compute: async () => ({ text, truncated, ... }).
exports.cachedCall = async ({ feature, scope, extra, ttlSeconds, compute }) => {
    const key = [feature, scope ?? "global", todayInTz(), hash(extra)].join("|");

    return memory.getOrFetch(
        key,
        () => cache.getOrSet("ai-explain", { key }, compute, ttlSeconds, isUsable),
        { ttlFor: (result) => (isUsable(result) ? ttlSeconds * 1000 : FAILURE_TTL_MS) }
    );
};

exports._memory = memory;
