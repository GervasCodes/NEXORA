# CHANGES-0: Phase 0, production hardening (complete, apart from items that need the Render dashboard)

## What the code showed (before any change)
| Log symptom | Real cause found in code |
|---|---|
| Pairs of `unread-count` calls a second apart | `Header.jsx` mounts `NotificationBell` TWICE (desktop nav and mobile bar), each with its own timer. The unread-messages badge polled on its own timer too. Extra tabs doubled it again. |
| `db pool saturated` 30/30 on home load | `category.service.js#listDepartments` ran about 4 queries per department, ALL at once, on every cache miss. With Redis permanently disconnected the cache never hit. Home also made 5 separate calls for its top sections. |
| Redis stops working after a blip | `retryStrategy` returned `null` after 5 attempts (reconnecting stops for good). |
| AI explain calls on page loads | Confirmed: no caching for `recommend`, `admin_forecast_explain`, `admin_personalization_explain`. |
| Slow auth | `auth.middleware.js` ran one DB query on every request. |
| Holiday decorations missing | See "Holiday theme". Four possible causes, one of which (Data Saver) hides it from most mobile visitors. |
| Pool size | Already has `keepAlive`. NOT raised: the ~220 ms query time points at region latency (runbook section 2). |

## Backend changes
- `utils/memoryTtlCache.js` (new): in-process TTL cache that shares in-flight fetches; off under NODE_ENV=test unless `MEMORY_CACHE_IN_TESTS=true`.
- `modules/auth/accountStatusCache.js` (new), `middleware/auth.middleware.js`: account status reused for 5 s (`AUTH_STATUS_CACHE_TTL_MS`, 0 = off). Cleared at once on suspend, unsuspend, role change, admin demotion, password change, account deletion (`admin.repository.js`, `account.repository.js`). Trade-off: with several backend instances the others catch up within the TTL.
- `notification.service.js`: unread count cached 5 s per user; cleared on create, read, read-all, delete.
- `config/redis.js`: retry never gives up (capped 15 s, jitter), TCP keep-alive, 30 s PING on the shared client (`REDIS_PING_INTERVAL_MS`), `reconnectCount()`; the "redis connected" log now carries the reconnect count.
- `utils/cache.js`: in-process fallback when Redis is missing or not "ready" (same versioned invalidation); `getOrSet` takes an optional `shouldCache`.
- `utils/mapLimit.js` (new): departments run 2 at a time, service-category counts 3 at a time.
- `GET /api/v1/categories/home` (new, public): departments, trust stats, services tile, hero slides and service count in one call. A failed section is `null`; an incomplete bundle is not cached. OpenAPI and roles matrix regenerated.
- `utils/aiResultCache.js` (new), `ai.service.js`: recommendation reasons cached per shopper, product list and day; admin forecast and personalization wording 6 h; a fallback is remembered 60 s only.
- `payment.controller.js`: every unsigned PawaPay callback accepted in production logs an error and sends a Sentry message. Startup is NOT made fatal (assumption: a leftover Render variable must not take payments down). One-line change in `envCheck.js` if you want it fatal.
- New env vars documented in `.env.example` and `envCheck.js`: `AUTH_STATUS_CACHE_TTL_MS`, `REDIS_PING_INTERVAL_MS`, `MEMORY_CACHE_IN_TESTS`.

## Frontend changes
- `utils/sharedPoller.js` (new): one timer and one in-flight request per key; no requests while the tab is hidden; results shared across tabs (BroadcastChannel); interval follows socket state. `NotificationBell.jsx` and `hooks/useUnreadMessagesCount.js` use it (45 s, or 180 s while the socket is connected).
- `utils/homeBootstrap.js` (new): `Home.jsx` (departments, Services count and cover, trust strip) and `HomeCarousel.jsx` (hero slides) read one `/categories/home` request. Each section falls back to its original endpoint if the bundle failed or left that part `null`, so an older backend still works.
- Holiday theme, decision: **a light static version is shown under Data Saver and reduced motion** (header lights or sparkles, logo accent, static greeting; no canvas, no animation, 12 elements instead of 22). Reason: Data Saver switches itself on for 2G/3G and `saveData` connections, so most mobile visitors never saw anything. Files: `context/HolidayContext.jsx` (new `lite`, `suppressedBy`), `components/HolidayHeaderAccents.jsx`, `components/holiday/HeaderAccents.jsx`, `components/HolidayToggle.jsx`. The toggle now stays visible and its tooltip names the reason ("Light festive decorations (Data Saver is on)"). Strings in `en.js` and `sw.js`. Please have a Kiswahili speaker check "Kiokoa Data" and "mwendo uliopunguzwa" (the app had no existing term for Data Saver).
- Admin Holiday theme card (`components/admin/HolidayThemeSettings.jsx`, wired into `AdminSettings.jsx`): switch, mode (auto, Christmas, New Year), start and end date, and the read-only "Right now on the storefront" box showing on or off and why (including `HOLIDAY_THEME_FORCE_OFF`). It saves with the page's normal Save button. The card is English-only like the rest of the admin pages.
- Fix found on the way: the delivery-band input in `AdminSettings.jsx` had `min="0.1"` with `step="0.5"`, so browsers rejected the usual 3 km and 5 km bands and blocked "Save settings" for the whole page. Now `step="0.1"`, with a test.
- Tests: `tests/utils/sharedPoller.test.js`, `tests/utils/homeBootstrap.test.js`, `tests/pages/admin/HolidayThemeSettings.test.jsx`, `tests/components/holiday/HeaderAccentsLite.test.jsx`; updated `useUnreadMessagesCount`, `HolidayContext`, `Holiday` tests. `docs/design/screen-inventory.generated.md` regenerated (one column changed for AdminSettings).

## Docs
- `docs/operations/production-runbook.md` (new): healthy values, caches and what clears them, Redis, PawaPay signed callbacks, `PHONE_ENCRYPTION_KEY` setup and rotation (with `scripts/reencryptPhones.js`), ClamAV plan, holiday diagnosis, and the database-region checklist.
- `docs/operations/administrator-manual.md`: holiday section rewritten for the new card and the light version; the "no card yet" note removed.

## Verified (real results)
- Frontend: `vitest run` 122 files, 836 tests, all passed. `npm run build` succeeded. `eslint` clean on every file I changed.
- Backend unit: 153 of 156 suites passed, 2338 of 2346 tests. The 3 failing suites (8 tests): `config/envExample` (MALIPOPAY_* and SNIPPE_* variables missing from `.env.example`), `jobs/scheduler` (duplicate scheduler file check), `payment/snippe.provider`. I ran the same 3 suites against your untouched original zip and they fail the same way, so they are not caused by this phase. I did not fix them (outside Phase 0).
- Pre-existing, not touched: 2 `eslint` errors in `LanguageToggle.jsx` (menu role focus), 16 warnings elsewhere, and `lint:i18n` reports 681 literal strings (mostly admin and seller pages that are English-only by existing convention); it exits with an error on the original code too.

## NOT verified
- No integration or database tests, no real Redis, no real MySQL.
- Nothing measured on Render: real pool use, response times, reconnect counts. The runbook's numbers are targets.
- Not tested in a real browser with two tabs, or with Data Saver on a real phone.
- Database and API region, TLS handshake cost and the database's connection limit: need the Render dashboard and the database console (checklist in the runbook). mysql2 has no TLS session reuse switch, so I did not change anything there.
- The live site is not checked, so whether `/api/v1/holiday-theme` currently says `active:false` is unknown to me.

## Manual steps on Render (nothing here changes by itself)
1. Remove `PAWAPAY_ALLOW_UNSIGNED_CALLBACKS`; enable signed callbacks in the PawaPay dashboard (runbook section 6).
2. Set `PHONE_ENCRYPTION_KEY` and `PHONE_ENCRYPTION_KEY_ID`, take a backup, run `reencryptPhones.js` (runbook section 7), before Phase 3.
3. Make sure `HOLIDAY_THEME_FORCE_OFF` is not `true` and, once deployed, switch the theme on in Platform settings.
4. Compare the backend and database regions and fix the ~220 ms round trip (runbook section 2).
5. Plan ClamAV or Cloudinary's scanning (runbook section 8).
6. `backend/.env` was inside the uploaded zip and is NOT in this delivery. If it was ever shared outside your team, rotate its secrets.
