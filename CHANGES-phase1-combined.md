# CHANGES-phase1-combined: Phase 1 (uploads) + Phase 1B (voice and microphone)

This zip holds every file changed in both parts, in their final state (files touched by both, such as `render.yaml`, `_headers`, `en.js`, `sw.js`, are merged). Unzip over the repo root.

## Render dashboard steps (both parts, do once)
1. Static Site > Settings > Headers: paste the CSP from `docs/FRONTEND_CSP.md` (now includes `https://api.cloudinary.com` in `connect-src`) and set `Permissions-Policy: geolocation=(self), camera=(), microphone=(self), payment=()`. Or sync `render.yaml`, which carries both.
2. Check the HTML document's response headers in the browser Network tab.
3. On the API service run `node scripts/uploadDiagnostics.js --site https://<site>`.

## Part A: file uploads

## Root cause (what was actually wrong)
Confirmed in the code and covered by tests. I could not open your live site or Render dashboard from here, so items 1 and 2 still need your check (see "Not verified").

1. **CSP blocked direct uploads (prime suspect, confirmed in the repo).** `connect-src` had `res.cloudinary.com` but not `https://api.cloudinary.com`, which is where `mediaUpload.js` POSTs. A CSP-blocked XHR only fires `error`, so the seller saw a generic "Network error" after 3 pointless retries. Render does not read `_headers`, so the fix must also be applied in the Render dashboard.
2. **Error handler hid the reason for failures.** `errorHandler.js` never sent `code`, so the client could not recognise `DIRECT_UPLOAD_UNAVAILABLE`; multer errors (file too large, wrong type) had no status and became **500** with raw key text; `MALWARE` and `DIRECT_UPLOAD_UNAVAILABLE` had no translation (the raw key was shown).
3. **Uploads could hang.** The XHR had no timeout, so a stalled connection stayed "uploading" forever.
4. **Voice notes rejected.** Browser recordings (`audio/webm` on Chrome/Android, `audio/mp4` on Safari) are WebM/MP4 containers, classified as video, so the audio-only route refused them. AAC (ADTS) and AMR were not recognised either.
5. **ClamAV failures were sticky.** If clamd was down at first use, the rejected init promise was cached until the next deploy; scans could also wait 60 s.
Checked and fine: the signed params (`timestamp`, `folder`, `allowed_formats`) match what `buildForm` sends; chunked upload headers; HEIC/HEIF/AVIF, WebP, MOV, M4A and PDF signatures.

## What changed
- `frontend/public/_headers`, `docs/FRONTEND_CSP.md`: `https://api.cloudinary.com` added to `connect-src` (kept identical, test enforces it). `render.yaml` now has a `headers:` block with the same rules, so Blueprint deploys apply them.
- `frontend/src/utils/mediaUpload.js`: 120 s timeout per request, jittered backoff, error codes (network, timeout, blocked, tooLarge, badType, unavailable, signature, server), CSP-violation detection (not retried), `uploadErrorKey()`.
- `frontend/src/utils/mediaPipeline.js`: shows the specific translated reason; one failed file never stops the others; Retry button already existed and now works with clear messages.
- `frontend/src/i18n/en.js`, `sw.js`: `upload.err.*` messages.
- `backend/src/middleware/errorHandler.js`: multer errors map to 413/415/400, `code` returned in the body (machine-style codes only).
- `backend/src/i18n/locales/en.js`, `sw.js`: `UPLOAD_*`, `DIRECT_UPLOAD_UNAVAILABLE`, `MALWARE` messages.
- `backend/src/middleware/fileContentValidation.middleware.js`, `utils/fileContentValidator.js`: browser voice notes (webm/mp4 declared `audio/*`), ADTS AAC, AMR.
- `backend/src/utils/malwareScan.js`: bounded wait (`CLAMAV_TIMEOUT_MS`, default 20 s), failed init no longer cached. `.env.example` documents it.
- New `backend/scripts/uploadDiagnostics.js` and `docs/operations/UPLOAD_TROUBLESHOOTING.md` (checklist).
- Tests: `backend/tests/unit/upload/*` (error mapping, voice-note validation, ClamAV timeout and recovery), `frontend/tests/utils/mediaUpload.test.js`, additions to `mediaPipeline.test.js` and `hostPolicy.test.js`.

## Verified (real results)
- Backend `tests/unit`: 2325 passed, 10 failed. The same 10 fail on your untouched zip (5 suites: openapiDrift, scheduler duplicate-file check, envExample for undocumented MALIPOPAY/SNIPPE vars, snippe provider, roles-matrix generated doc). Not caused by this phase; not fixed here.
- Backend `tests/integration`: 124 passed.
- Frontend `vitest`: 853 passed (123 files). `eslint` on changed files clean. `npm run build` succeeded. `lint:i18n` reports 681 existing JSX literals, none in files I changed.

## Not verified / needs you
1. **Paste the new CSP into Render > Static Site > Settings > Headers** (or sync the Blueprint) and confirm `connect-src` in the live HTML response headers. Until then the live site is unchanged.
2. Real uploads against Cloudinary, a real ClamAV daemon, and the live site were not possible here. Run `node scripts/uploadDiagnostics.js --site https://<site>` on Render.
3. The seller-side wizard and chat use the existing UI; I did not do a phone-device test.
5. The 70 CSP console violations: I could not list the blocked URLs from here. Run the `securitypolicyviolation` snippet from the plan and send me the list; I did not add hosts blindly.

## Assumptions
- A 503 from the upload host is treated as transient (retried); a CSP block is not retried.
- No server-side multipart fallback was added for product media: the old `/products/:id/images|videos` routes still exist, but I did not wire the wizard to them.

## Part B: voice search and microphone

## Causes (confirmed in code)
1. `Permissions-Policy: ... microphone=() ...` disabled the microphone site-wide, so `SpeechRecognition` and `getUserMedia` (voice search and chat voice notes) were refused whatever the code did. Now `microphone=(self)`; `camera=()` and `payment=()` unchanged. The backend sets no Permissions-Policy of its own.
2. `SearchBox` hardcoded `en-US`, so Kiswahili was misread.
3. `onerror` only stopped the pulse, so every failure looked like "nothing happens".
4. Button labels were hardcoded English.

## Changes
- `frontend/public/_headers`, `render.yaml`, `docs/FRONTEND_CSP.md`: `microphone=(self)` (identical in all three; test enforces it).
- New `frontend/src/hooks/useVoiceSearch.js`: states idle / listening / error / unsupported; language from the app (sw-TZ then sw-KE; en-TZ then en-US, with fallback if the browser rejects a code); interim results; auto-stop after 2 s of silence; tap to stop; HTTPS-only; hidden when unsupported (e.g. Firefox); aborts on unmount.
- `SearchBox.jsx` rewritten on the hook (live text while speaking, aria-live status, specific error messages). `NexoraAIDrawer.jsx` gets a mic button using the same hook.
- Messages for not-allowed (with how to re-enable the mic), service-not-allowed, no-speech, audio-capture, network, language-not-supported, unknown, in `en.js` and `sw.js` (`voice.*`).
- `ConversationThread.jsx`: voice-note recorder now says "no microphone found" for `NotFoundError` instead of always "denied".
- `backend/scripts/uploadDiagnostics.js` and `docs/operations/UPLOAD_TROUBLESHOOTING.md` now check/mention the microphone header.
- Tests: `tests/hooks/useVoiceSearch.test.jsx` (13: language, fallback, interim/final, silence stop, tap-stop, each error code, unsupported/no-HTTPS, unmount cleanup), header tests in `hostPolicy.test.js`.

## Verified
Frontend vitest 867 passed (124 files), eslint clean on changed files, `npm run build` OK. `lint:i18n` shows only existing literals in `NexoraAIDrawer.jsx` (not from this change).

## Not verified / needs you
1. **Paste `Permissions-Policy: geolocation=(self), camera=(), microphone=(self), payment=()` in Render > Static Site > Settings > Headers** (or sync the Blueprint), then check the HTML document's response headers in the Network tab. Live site unchanged until then.
2. Real microphone and speech recognition on phones (Chrome Android, iOS Safari) were not testable here; tests use a mocked `SpeechRecognition`. Browser speech services may not support sw-TZ on every device; the app then shows the language message.
3. Backend tests not re-run (no backend change in this phase beyond the diagnostic script).
