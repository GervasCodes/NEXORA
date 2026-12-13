# CHANGES: Phase 6 (themes) and Phase 7 (final QA and documentation)

Scope note: in this delivery I built Phase 6 and Phase 7 only. The other phases in the brief (0 to 5B) were not part of this work, so they are neither included nor re-verified here.

## Phase 7: real results

Environment: fresh `npm ci` in `frontend/` and `backend/`.

| Check | Result |
|-------|--------|
| Frontend tests (`vitest run`) | 1092 passed, 3 failed (1095) |
| Frontend `npm run build` | passes |
| Frontend `npm run lint` | 2 errors, 16 warnings. Both errors are in `LanguageToggle.jsx` (lines 161, 194, `interactive-supports-focus`), not touched here |
| Frontend `lint:i18n` | fails: 682 hard-coded strings repo-wide, none in the new files |
| Backend tests (`npm test`) | 2472 passed, 14 failed (2486), in 9 suites |
| Backend `eslint .` | 0 errors, 19 warnings |

Failing frontend tests: `NexoraAIDrawer.test.jsx` (sends a typed message: history expectation), `pageTitles.test.js` (`pages/AssistantPage` sets no title), `screenInventory.test.js` (generated doc out of date).

Failing backend tests: `ai.routes`, `ai.service` (history cap of 6 turns), `chatPrompt` (off-topic wording), `.env.example` (9 undocumented variables, e.g. `MALIPOPAY_CARD_*`), `openapi.yaml` drift, `roles-matrix.generated.md` stale, `jobs/index.js` duplicate scheduler file check, SQL interpolation allow-list, `snippe.provider` (6 tests). I did not change the backend, did not re-run these on the untouched zip, and did not fix them. The AI ones look like fallout from the AI-assistant phase (tests still expecting the old 6-turn history and old prompt); the doc ones need the generators re-run (`npm run docs:openapi:sync`, then regenerate the roles matrix and screen inventory).

Not done in Phase 7 (needs a browser, phone or live services): the manual checklist. It is written up as `docs/QA_FINAL_CHECKLIST.md` with nothing ticked. Also not done: admin manual sections for uploads, headers, AI settings, payment numbers and holiday settings (those belong to phases not built here; no admin manual file exists in `docs/`, so only themes got a page). No new environment variables, so `.env.example` is unchanged.

## Phase 6: themes

## What changed
- Named colour palettes on top of light/dark/system: Ocean, Savanna, Forest, Sunset, High contrast (each light + dark). Default is unchanged: no attribute, no CSS override.
- `ThemeContext` now exposes `palette` / `setPalette` (safe storage, invalid values ignored, choosing Default clears storage).
- Theme picker (`ThemePicker`): mode + palette swatches, applies instantly (live preview), 44 px targets, 2-column grid at 360 px, en + sw. Used in Account (replaces the raw mode buttons, still saves mode to the profile), in a navbar popover (`ThemeMenu`, desktop) and in the mobile drawer.
- No flash on load: new external `public/theme-boot.js` applies the stored mode and palette before first paint (also fixes the old dark-mode flash). `boot.css` follows an explicit stored mode over the OS setting. No inline script, CSP untouched.
- "My" chat bubble gradient now uses `--color-bubble-from/--color-bubble-to` (default values equal the old hard-coded colours).
- Dark palettes lighten teal so `text-teal` passes AA; badges on a teal fill switch to the dark ink in those palettes.
- Holiday theme / New Year celebration: they use fixed gold/frost on `abyss` surfaces, and `frost on abyss` is in the contrast check for every palette. Not visually checked in a browser.

## Verified (real runs)
- New tests: 122 (palette contrast + CSS sync + start-up script sync), 5 (ThemeContext persistence), 3 (ThemePicker). All pass. Header test still passes (mock extended).
- Contrast: 14 token pairs x 5 palettes x light/dark must be >= 4.5:1. High contrast body text >= 7:1.
- `eslint` on every touched file: clean. `npm run build`: passes; `theme-boot.js` and the palette CSS are in the output.
- Full frontend suite: 1092 passed, 3 failed. The 3 failures are in code this phase did not touch: `NexoraAIDrawer.test.jsx` (send message), `pageTitles.test.js` (`pages/AssistantPage` has no title), `screenInventory.test.js` (generated doc out of date). I did not re-run them on the untouched zip.
- `lint:i18n` reports 682 literal strings repo-wide (existing); none are in the new files.

## Not verified / not done
- Not looked at in a real browser or on a 360 px device (no visual check of each palette). Do the manual pass in Phase 7.
- Palette is not synced to the account (optional in the brief): needs a migration and an account validator change. Say if you want it.
- Backend tests not run (no backend change).
- Existing Default-theme pairs below AA, left alone on purpose: `text-frost` on `bg-mango` buttons 1.9:1 (12 places), `text-teal` on dark page 3.7:1, `text-coral` on light page 3.5:1. In the new palettes teal and coral text pass; frost-on-mango buttons still fail in every palette until those buttons switch to `text-abyss`.
- Signed-in users still change theme from Account (the header toggle was already guest-only).

## Assumptions
- Palette is a device preference, applied to the whole app, independent of mode.
- Header popover is desktop; mobile uses the drawer section.
