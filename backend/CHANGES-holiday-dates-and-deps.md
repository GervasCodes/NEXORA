# Holiday dates + dependency fixes

## Holiday theme (auto mode)
- Christmas: 1 Dec - 30 Dec
- New Year: 1 Jan - 10 Jan (starts at midnight on 1 Jan, Dar es Salaam time)
- 31 Dec shows no decorations (gap between the two seasons). To keep Christmas on 31 Dec, change `day <= 30` to `day <= 31` in backend/src/utils/holidayTheme.js.

IMPORTANT: backend/.env has HOLIDAY_THEME_FORCE_OFF=true. That kill switch hides the theme whatever the dates are.
Set it to false (or remove it) in your local .env and on Render, and make sure the admin holiday switch is on.

## Dependencies
- backend: npm audit fix (lockfile only): critical and high vulnerabilities cleared (37 -> 32 moderate, dev-tool only).
- frontend: react-router 7.18.7, ws, cross-spawn, vitest chain updated within existing ranges (13 -> 8 moderate, eslint 8 chain only).
- backend/package.json: allowScripts entries for protobufjs and @playwright/browser-chromium (silences the install-scripts warning; chromium download skipped).
- New root package.json with install:all / build / test scripts, so running npm in C:\NEXORA no longer fails with ENOENT.

## Tests
- Holiday util/service tests updated for the new dates.
- backend/tests/setupEnv.js pins HOLIDAY_THEME_* so a real .env no longer breaks holidayTheme.routes.test.js.
