  # Production runbook: healthy values, caches, keys (Phase 0)

Audience: whoever looks after the Render services. Written from the Render logs of 12 Dec 2026 and from reading the code. **Numbers marked "target" are proposed healthy values, not measurements.** Measure on the live service for a week and adjust them.

## 1. Quick health check

| Check | How | Healthy |
|---|---|---|
| API and database | `GET <API>/health` | HTTP 200, `status: ok`. 503 / `degraded` means MySQL is unreachable. |
| Redis | same response, `redis` field | `ok`. `disabled` (not configured) and `unavailable` do not stop the app: it falls back to in-process caches and direct database reads. |
| Holiday theme | `GET <API>/api/v1/holiday-theme` | `{"active":false}` outside the season is normal. |

## 2. Database round trip and the connection pool

What the logs showed: every query took about 220 ms, so `unread-count` took about 670 ms, and `db pool saturated` (30 of 30 busy) appeared on every home page load.

- A database in the **same region** as the API normally answers a trivial query in a few milliseconds. About 220 ms per query is what a cross-region or cross-provider link looks like. **Target after fixing the region: a trivial `SELECT 1` well under 30 ms.** Fixing this is worth more than any code change here.
- **Cannot be checked from the code, check in the Render dashboard and your database provider's console:** (1) the backend service region, (2) the database region, (3) whether the database sits behind a public hostname with TLS (every new connection then pays several round trips for the handshake, which is why idle connections are kept warm: `keepAlive` is already on in `config/db.js`), (4) the database's own `max_connections` limit before anyone raises `DB_POOL_CONNECTION_LIMIT` (default 30).
- Do **not** raise the pool size first. More connections on a slow link only move the queue to the database.
- The log line to watch: `db pool saturated - a query had to wait for a free connection` (also sent to Sentry, tag `area: db-pool`). It is logged when a query has to wait. **Target: rare (a few per day at peak), never on every home page load.** If it returns on every load, look at section 5 first (caches not working), then at the region.

What Phase 0 changed to cut connection use:

| Change | Effect |
|---|---|
| Home page: one `GET /categories/home` instead of five calls | One connection instead of five; the bundle is cached about 30 s server-side and 15 s in the browser |
| `listDepartments` runs 2 departments at a time instead of all at once | Was about 4 queries per department, all at the same moment |
| Auth check cached 5 s per account (in-process) | Removes one query from nearly every authenticated request |
| Unread count cached 5 s per user, cleared when notifications change | Removes most `unread-count` queries |
| One shared poll per user in the browser, only while the tab is visible | The header mounted two bells, so every tab sent pairs of identical calls |
| Cache fallback when Redis is down | Before, every request ran the full database fan-out while Redis was unavailable |

## 3. Expected response times (targets, same-region database)

| Endpoint | Target p95 |
|---|---|
| `GET /health` | under 300 ms |
| `GET /notifications/unread-count` | under 200 ms (usually served from cache) |
| `GET /categories/home` | under 400 ms warm, under 1.5 s cold |
| Authenticated request overhead from the auth check | under 5 ms when cached |

Until the database is moved to the same region these will not be met. The pattern to recognise: response time equals roughly (number of queries) x 220 ms.

## 4. Redis

What was wrong: the client stopped reconnecting for good after 5 failed attempts, and commands failed while it was reconnecting.

Now: it retries forever (delay grows to 15 s, with jitter), sends TCP keep-alive and a `PING` every 30 s (`REDIS_PING_INTERVAL_MS`) so an idle connection is not dropped silently, and `cache.js` serves from an in-process cache while Redis is not ready.

- `redis connected` is logged each time the client becomes ready; the log line carries a `reconnects` count since the process started.
- **Target: 0 to a few reconnects per day** (a deploy or a provider restart accounts for some). A reconnect every 5 minutes means the Redis host or a proxy is closing connections: lower `REDIS_PING_INTERVAL_MS` (for example 15000), and check the provider's idle timeout.
- The `Stream isn't writeable and enableOfflineQueue options is false` message right after a deploy was the client reconnecting. Occasional is expected; repeated is not.

## 5. In-process caches (what is cached, how long, what clears it)

| Cache | TTL | Cleared by |
|---|---|---|
| Account status in the auth middleware (`AUTH_STATUS_CACHE_TTL_MS`, 0 turns it off) | 5 s | Suspend, unsuspend, role change, admin demotion, password change, account deletion |
| Unread notification count | 5 s | New, read, read-all, delete |
| Category / department / home bundle | 30 to 45 s | Category writes (`bumpVersion`) |
| AI "explain" text (recommendation reasons) | 1 day per shopper and product list | New product list = new entry |
| AI "explain" text (admin forecast, personalization) | 6 hours | Trend direction changes = new entry |
| A failed or capped AI call | 60 s | Time |

These are per backend instance. With **more than one instance**, a write clears the instance that handled it; the others catch up within the TTL (at most 45 s, 5 s for auth). Keep that in mind before running two instances.

AI cost on page load: `recommend`, `admin_forecast_explain` and `admin_personalization_explain` no longer call the model on each visit. Check `ai_usage_log` (or the admin AI quality panel): the call count for these features should be roughly one per shopper per day, not one per page view.

## 6. Payment callbacks: PawaPay signed callbacks

`PAWAPAY_ALLOW_UNSIGNED_CALLBACKS` exists for local testing only. If it is set in production, every unsigned callback now logs `SECURITY: accepted an UNSIGNED PawaPay callback in production` at error level and sends a Sentry message. (The deposit is still re-read from PawaPay's API, so a forged callback cannot mark an order paid on its own, but that is a safety net, not a reason to leave it on.)

To fix: (1) enable signed callbacks (public-key signing) in the PawaPay dashboard and complete the setup described in `docs/WEBHOOK_VALIDATION.md` and `docs/PAYMENT_PROVIDERS.md`; (2) send a test deposit and confirm the callback is accepted with a signature; (3) remove `PAWAPAY_ALLOW_UNSIGNED_CALLBACKS` from the Render environment and redeploy; (4) confirm the error line no longer appears. Optional hardening: add the variable to the fatal list in `config/envCheck.js` so the server refuses to start with it on. It is not fatal today on purpose: a leftover variable should not take payments down.

## 7. Payer phone numbers: dedicated encryption key and rotation

Today, with `PHONE_ENCRYPTION_KEY` unset, stored payer phone numbers are encrypted with a key derived from `JWT_SECRET`. Rotating `JWT_SECRET` would make them unreadable, and one leaked secret would expose both sessions and phone numbers. **Set the dedicated key before Phase 3 stores more numbers.**

First-time setup:
1. Generate a key: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. Store it in a password manager. If it is lost, the encrypted numbers cannot be recovered.
2. In Render set `PHONE_ENCRYPTION_KEY=<that key>` and `PHONE_ENCRYPTION_KEY_ID=k1`. Redeploy. From now on new numbers are written in the v2 format. Old numbers (legacy format) still decrypt with the `JWT_SECRET`-derived key.
3. Take a database backup.
4. From `backend/`, run `node scripts/reencryptPhones.js` (dry run, prints counts only), then `node scripts/reencryptPhones.js --apply`. It is safe to re-run, never prints numbers and leaves unreadable rows untouched (it reports how many).
5. Only after the script reports nothing left to convert is it safe to rotate `JWT_SECRET` in future.

Rotating the dedicated key later:
1. Generate a new key and a new id (for example `k2`).
2. Set `PHONE_ENCRYPTION_KEY=<new>`, `PHONE_ENCRYPTION_KEY_ID=k2`, `PHONE_ENCRYPTION_KEY_PREVIOUS=<old key>`. Redeploy.
3. Backup, then run the re-encryption script (`--apply`).
4. When the script reports everything is on `k2`, you may remove `PHONE_ENCRYPTION_KEY_PREVIOUS`.

## 8. Virus scanning (ClamAV): plan

Status: `CLAMAV_HOST` is not set, so `utils/malwareScan` skips scanning (one info log per process, no boot warning) and uploads that pass through the API go straight through unscanned. This is a supported setup, not an error. This is **not** what breaks uploads (Phase 1 covers that). Note that photos and videos uploaded straight from the browser to Cloudinary never pass through the API, so a ClamAV service would not see them.

Options, in the order I would consider them:
1. **Cloudinary's malware scanning add-on** for direct uploads (covers the path ClamAV cannot). Check the add-on's availability and price for your plan before choosing it.
2. **A small ClamAV service** (the official `clamav` Docker image, as a Render private service with a persistent disk for signature updates; it needs roughly 1 GB of memory or more because of the signature database). Then set `CLAMAV_HOST` (the private service hostname) and `CLAMAV_PORT` (3310). This covers documents, KYC files and chat attachments that go through the API.
3. Do both, if documents and chat attachments are the main risk.

Before turning scanning on, Phase 1 must confirm an unreachable scanner does not hang or silently fail uploads (the code throws when `CLAMAV_HOST` is set but the scan fails, by design; set `CLAMAV_FAIL_OPEN=true` to accept uploads unscanned while the scanner is down).

## 9. Holiday decorations not showing: how to find the cause

1. Open `GET <API>/api/v1/holiday-theme`.
2. `{"active":false}`: server-side. Open Admin, Platform settings, Holiday theme card: the box "Right now on the storefront" states the reason. Common: the switch is off (it is off by default unless `HOLIDAY_THEME_DEFAULT=on`), or `HOLIDAY_THEME_FORCE_OFF=true` is set in Render (it is `true` in the local `.env`).
3. `{"active":true,...}` but nothing visible: a visitor-side reason. The visitor dismissed it with the header button, or is on Data Saver / reduced motion and sees only the light static version (header lights or sparkles and the logo accent, no snow or fireworks). The header button's tooltip says which.
