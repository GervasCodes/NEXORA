import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PALETTE_DATA, PALETTE_KEYS, CONTRAST_PAIRS, FROST } from "../../src/utils/paletteData";
import { VALID_PALETTES, DEFAULT_PALETTE, PALETTES, isValidPalette, applyPaletteToDocument } from "../../src/utils/palettes";

const css = readFileSync(resolve(process.cwd(), "src/palettes.css"), "utf8");
const indexCss = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");
const bootJs = readFileSync(resolve(process.cwd(), "public/theme-boot.js"), "utf8");

const luminance = (triplet) => {
    const [r, g, b] = triplet.split(" ").map(Number);
    const f = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
};
const pick = (tokens, name) => (name === "frost" ? FROST : tokens[name]);

describe("palette contrast (WCAG AA 4.5:1)", () => {
    for (const key of PALETTE_KEYS) {
        for (const mode of ["light", "dark"]) {
            for (const pair of CONTRAST_PAIRS) {
                if (pair.mode !== "both" && pair.mode !== mode) continue;
                it(`${key} ${mode}: ${pair.fg} on ${pair.bg} (${pair.why})`, () => {
                    const tokens = PALETTE_DATA[key][mode];
                    expect(contrast(pick(tokens, pair.fg), pick(tokens, pair.bg))).toBeGreaterThanOrEqual(4.5);
                });
            }
        }
    }

    it("high-contrast palette reaches AAA (7:1) for body text", () => {
        for (const mode of ["light", "dark"]) {
            const t = PALETTE_DATA.contrast[mode];
            expect(contrast(t.ink, t.paper)).toBeGreaterThanOrEqual(7);
            expect(contrast(t.ash, t.paper)).toBeGreaterThanOrEqual(7);
        }
    });

    it("every palette defines the same token set in light and dark", () => {
        const reference = Object.keys(PALETTE_DATA.ocean.light).sort();
        for (const key of PALETTE_KEYS) {
            expect(Object.keys(PALETTE_DATA[key].light).sort()).toEqual(reference);
            expect(Object.keys(PALETTE_DATA[key].dark).sort()).toEqual(reference);
        }
    });
});

describe("generated palettes.css", () => {
    it("matches the data file (run `npm run build:palettes` if this fails)", () => {
        for (const key of PALETTE_KEYS) {
            for (const mode of ["light", "dark"]) {
                const selector = mode === "dark" ? `html[data-palette="${key}"].dark` : `html[data-palette="${key}"]`;
                const start = css.indexOf(`${selector} {`);
                expect(start, `${selector} missing`).toBeGreaterThan(-1);
                const body = css.slice(start, css.indexOf("}", start));
                for (const [token, value] of Object.entries(PALETTE_DATA[key][mode])) {
                    expect(body).toContain(`--color-${token}: ${value};`);
                }
            }
        }
    });

    it("never overrides the default look or frost", () => {
        expect(css).not.toContain("--color-frost");
        expect(css).not.toMatch(/(^|\n):root/);
        expect(indexCss).toContain("--color-bubble-from: 124 58 237;");
    });
});

describe("palette helpers", () => {
    it("lists default first and only known palettes", () => {
        expect(VALID_PALETTES[0]).toBe(DEFAULT_PALETTE);
        expect(PALETTES.map((p) => p.key)).toEqual(VALID_PALETTES);
        expect(PALETTES.every((p) => p.swatch.length === 3 && p.swatch.every((h) => /^#[0-9a-f]{6}$/.test(h)))).toBe(true);
        expect(isValidPalette("ocean")).toBe(true);
        expect(isValidPalette("neon")).toBe(false);
    });

    it("sets and clears data-palette on <html>", () => {
        applyPaletteToDocument("forest");
        expect(document.documentElement.getAttribute("data-palette")).toBe("forest");
        applyPaletteToDocument("default");
        expect(document.documentElement.hasAttribute("data-palette")).toBe(false);
        applyPaletteToDocument("bogus");
        expect(document.documentElement.hasAttribute("data-palette")).toBe(false);
    });

    it("start-up script knows exactly the same palettes and storage keys", () => {
        const listed = bootJs.match(/var PALETTES = \[(.*?)\]/)[1].match(/"(\w+)"/g).map((s) => s.replace(/"/g, ""));
        expect(listed).toEqual(PALETTE_KEYS);
        expect(bootJs).toContain('"nexora_theme"');
        expect(bootJs).toContain('"nexora_palette"');
    });
});
