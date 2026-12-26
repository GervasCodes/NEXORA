# CHANGES-phase2: New Year celebration and fireworks

## What changed
**Fireworks.** `holiday/particles.js` has a new rocket, burst and spark engine (peony, ring and willow bursts, a short trail per spark). The New Year theme now draws it (`FireworksCanvas.jsx`, "ambient" budget) in place of the old confetti bursts, and keeps the gold sparkles. It is `pointer-events: none` and `aria-hidden`, pauses while the tab is hidden, stops on unmount, and caps live sparks (110 ambient, 320 show; x0.6 on phones; x0.5 on devices with 4 cores or fewer, or 2 GB of memory or less). A frame-rate governor lowers the budget by 30% (floor 30%) when frames average slower than about 38 fps and raises it again when they are fast.

**Celebration overlay.** `CelebrationUI.jsx` is a lazy chunk, requested only inside the New Year window. It runs for 60 s with a "Happy New Year 2027" greeting (en/sw), full-show fireworks, a NEXORA message that changes every 12 s, a progress bar and a clear **Skip** button. It is a modal dialog: focus moves to Skip, Tab stays inside, Esc closes, focus is restored and page scroll is locked while it plays. No audio element is ever created.

**When it plays** (`utils/celebration.js` for the rules, `CelebrationMount.jsx` for the timing):
- **At midnight on 1 Jan 2027 in Africa/Dar_es_Salaam** if the app is open. The server sends `startsAt` (the real instant of that midnight) plus its own clock, and the client corrects the device clock by the difference, so the phone's time zone or a wrong clock does not matter.
- **Otherwise once, on the first app open from 1 to 10 Jan.**
- **At most once per device per year** (`nexora_newyear_celebration:<year>`, written when it starts, so a reload or a second tab does not replay it).
- **Reduced motion or Data Saver: never the overlay.** They get a static, closable greeting banner (`nexora_newyear_banner:<year>`).
- It waits, and is not lost, while the visitor is on `/checkout` or the tab is hidden.
- It does nothing for a visitor who turned the festive decorations off.

**31 December countdown (decision, one constant).** `NEW_YEAR_EVE_COUNTDOWN = true` in `backend/src/utils/holidayTheme.js`. Dec 31 now counts as the New Year theme (it showed nothing before) and a countdown banner (`HH:MM:SS` to midnight) hands over to the celebration. Set the constant to `false` to restore "nothing on 31 Dec"; the backend tests encode the current choice.

**Admin.**
- *Preview:* a **Preview the celebration** button in the Holiday theme card replays it in the admin's browser only. It ignores the date and the once-per-year memory and is never recorded as "played".
- *Kill switches:* the existing `HOLIDAY_THEME_FORCE_OFF=true` stops the celebration (the theme is inactive, so no celebration phase is sent). A new platform setting `holiday_celebration_enabled` (default on, in the same card and the same audit trail) stops only the celebration. The status box also says what the celebration is doing today.

**API.** `GET /api/v1/holiday-theme` adds a `celebration` block only during the window: `{ phase, year, startsAt, serverTime, durationSeconds }`. Outside it the response is exactly as before. While the block is present the cache is 5 s instead of 60 s so `serverTime` stays accurate.

## Files
Backend: `utils/holidayTheme.js`, `modules/holidayTheme/{service,controller}`, `modules/settings/settings.service.js`, `modules/admin/admin.validator.js`.
Frontend: `utils/celebration.js`, `context/HolidayContext.jsx`, `components/CelebrationMount.jsx`, `components/holiday/{CelebrationUI,FireworksCanvas,HolidayLayer,particles}`, `components/admin/HolidayThemeSettings.jsx`, `pages/admin/AdminSettings.jsx`, `App.jsx` (mounts `CelebrationMount`), `i18n/en.js`, `i18n/sw.js`.
Docs: `docs/operations/administrator-manual.md` (new "New Year celebration" section).
No new migration (the setting is a row in `platform_settings`, created on first save) and no new environment variable, so `.env.example` is unchanged. `backend/.env` is NOT in this zip.

## Verified (real runs)
- **Backend** `npm test`: 2462 passed, 11 failed across 6 suites, none touching holiday code. 10 of them (openapi drift, generated roles-matrix doc, `.env.example` check, scheduler duplicate-file check, Snippe provider) fail identically on the untouched upload. The 6th (`roleMatrix`) timed out in the full run but passes (8/8) when run alone, both on the untouched upload and on this change.
- **Backend holiday suites**: 66 pass, including date logic across the Dec to Jan rollover, midnight at exactly 21:00 UTC, UTC and New York zones, the kill switch, and the celebration switch.
- **Frontend** `npm test`: 935 passed, 0 failed (129 files). `npm run build` succeeds. ESLint is clean for every file touched here; the 3 remaining lint errors and the 683 `lint:i18n` literals are in files this phase did not touch (the admin card is English-only like the rest of the admin pages, and now also has English-only strings for the new switch and button).

## Not verified
- Nothing was run in a real browser: the fireworks' look and frame rate on real phones, the focus behaviour with a screen reader, and the overlay on a slow connection are untested. Please open Admin, Platform settings and press **Preview the celebration** at 360 px and on a cheap phone before 31 Dec.
- The Render environment was not available: `HOLIDAY_THEME_FORCE_OFF` must be `false` there, and the theme switch must be on, or nothing (theme or celebration) shows. Check `/api/v1/holiday-theme` on the live API on 31 Dec: it should show `"mode":"newyear"` and a `celebration` block.
- The Render static-site headers were not touched in this phase (no new hosts are needed: it is all canvas, no network or media).

## Assumptions
- Admin preview plays even if the server theme is off or `HOLIDAY_THEME_FORCE_OFF` is true (it is local to the admin's browser, so nobody else is affected). It still respects reduced motion (static greeting). Data Saver does not block the preview, because pressing the button is an explicit request.
- The celebration waits on `/checkout` rather than interrupting a payment; it plays after the visitor leaves that page.
- `holiday_celebration_enabled` is a new platform setting rather than a second environment variable, so it can be changed without a deploy.
