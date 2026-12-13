import { PALETTE_DATA, PALETTE_KEYS } from "./paletteData";

// Named colour palettes (Phase 6), layered on top of light/dark/system.
// "default" is today's look: it has no data-palette attribute and no CSS override.
export const DEFAULT_PALETTE = "default";
export const PALETTE_STORAGE_KEY = "nexora_palette";
export const VALID_PALETTES = [DEFAULT_PALETTE, ...PALETTE_KEYS];

const toHex = (triplet) =>
    "#" + triplet.split(" ").map((n) => Number(n).toString(16).padStart(2, "0")).join("");

// Three swatch colours per palette (page, brand, call-to-action) for the picker.
const DEFAULT_SWATCH = ["#f7f8fb", "#1d4ed8", "#f5a623"];

export const PALETTES = VALID_PALETTES.map((key) => ({
    key,
    labelKey: `theme.palette.${key}`,
    swatch: key === DEFAULT_PALETTE
        ? DEFAULT_SWATCH
        : [
            toHex(PALETTE_DATA[key].light.paper),
            toHex(PALETTE_DATA[key].light["azure-deep"]),
            toHex(PALETTE_DATA[key].light.mango)
        ]
}));

export const isValidPalette = (value) => VALID_PALETTES.includes(value);

export function readStoredPalette() {
    try {
        const stored = localStorage.getItem(PALETTE_STORAGE_KEY);
        return isValidPalette(stored) ? stored : DEFAULT_PALETTE;
    } catch {
        return DEFAULT_PALETTE;
    }
}

export function applyPaletteToDocument(palette) {
    const root = document.documentElement;
    if (!palette || palette === DEFAULT_PALETTE || !isValidPalette(palette)) {
        root.removeAttribute("data-palette");
    } else {
        root.setAttribute("data-palette", palette);
    }
}
