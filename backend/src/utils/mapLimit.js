/**
 * mapLimit.js (Phase 0): like Promise.all(items.map(fn)) but never runs more
 * than `limit` calls at once, and keeps the original order. Used where a loop
 * fans out several database queries per item: unbounded, a handful of items
 * can occupy the whole connection pool at once.
 */
module.exports = async (items, limit, fn) => {
    const results = new Array(items.length);
    let next = 0;
    const worker = async () => {
        while (next < items.length) {
            const index = next++;
            results[index] = await fn(items[index], index);
        }
    };
    const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker);
    await Promise.all(workers);
    return results;
};
