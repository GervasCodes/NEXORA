// Phase 0 (production hardening): the home page's top sections (departments,
// Services tile count and cover, trust strip, hero slides) used to make five
// separate API calls on load, each holding a database connection on a server
// that was already running out of them. GET /categories/home returns all five
// in one response (see backend category.service.js#getHomeBootstrap).
//
// Each section reads its part with getHomeSection(name, fallback):
//  - one shared request, reused for 30 s (several components, route changes);
//  - if the bundle failed, or the server could not build that section (it is
//    null), only THAT section falls back to its original endpoint, so an old
//    backend or a partial failure behaves exactly as before.
import api from "../api/client";

const REUSE_MS = 30000;
let current = null;

export function loadHomeBootstrap() {
    if (current && Date.now() - current.at < REUSE_MS) return current.promise;

    const entry = {
        at: Date.now(),
        promise: api
            .get("/categories/home")
            .then(({ data }) => data?.data || null)
            .catch(() => null)
    };
    current = entry;
    // A failed bundle is not remembered: the next section asks again.
    entry.promise.then((bundle) => {
        if (!bundle && current === entry) current = null;
    });
    return entry.promise;
}

export async function getHomeSection(name, fallback) {
    const bundle = await loadHomeBootstrap();
    const value = bundle ? bundle[name] : null;
    if (value !== null && value !== undefined) return value;
    return fallback();
}

// Test helper.
export function _resetHomeBootstrap() {
    current = null;
}
