# Colour themes (Phase 6)

NEXORA has two independent choices, both remembered per device (localStorage, keys `nexora_theme` and `nexora_palette`):

- **Mode**: System / Light / Dark (unchanged; also saved to the account profile).
- **Colour theme**: Default, Ocean, Savanna, Forest, Sunset, High contrast. Each has a light and a dark variant.

The Default has no override at all, so existing users see exactly what they saw before.

## How it works
- Palette tokens live in `frontend/src/utils/paletteData.js` (single source of truth).
- `npm run build:palettes` generates `frontend/src/palettes.css` (selectors `html[data-palette="ocean"]` and `html[data-palette="ocean"].dark`). Never edit the CSS by hand; a test fails if it drifts from the data.
- `frontend/public/theme-boot.js` (an external file, so the CSP is unchanged) applies the stored mode and palette before first paint. If you add a palette, add its key to the list at the top of that file (a test checks the list).
- Chat bubbles use `--color-bubble-from/--color-bubble-to`, so they follow the palette.

## Adding or changing a palette
1. Edit `paletteData.js` (light and dark must define the same tokens).
2. `npm run build:palettes`, then add `theme.palette.<key>` to `en.js` and `sw.js` and the key to `theme-boot.js`.
3. `npx vitest run tests/utils/palettes.test.js`: every palette must reach WCAG AA (4.5:1) on the listed token pairs.

## Known limits
- Not synced to the account yet (device only).
- Pairs that already fail AA in the Default theme are left as they are, see CHANGES-phase6.md.
