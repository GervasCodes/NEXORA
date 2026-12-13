// Single source of truth for the named colour palettes (Phase 6).
//
// Each palette has a `light` and a `dark` token set. Values are space-separated
// RGB triplets, exactly like the tokens in index.css, so Tailwind's
// `rgb(var(--color-x) / <alpha>)` keeps working. `frost` is intentionally NOT
// here: it is a fixed light colour for fixed-dark surfaces.
//
// The default palette has no entry: it is the CSS in index.css, untouched.
//
// src/palettes.css is GENERATED from this file:  npm run build:palettes
// tests/utils/palettes.test.js fails if the two drift apart and enforces
// WCAG AA over the token pairs below.

export const FROST = "247 248 251";

// bubbleFrom / bubbleTo: the gradient behind "my" chat bubbles (text-frost on top).
export const PALETTE_DATA = {
    ocean: {
        light: {
            paper: "244 249 253", ink: "10 27 46", ash: "71 91 112", line: "214 228 240",
            abyss: "5 20 38", abyss2: "11 33 58",
            azure: "56 160 230", "azure-light": "140 200 240", "azure-deep": "3 82 160",
            mango: "245 166 35", "mango-dark": "214 141 15",
            teal: "7 110 120", coral: "190 60 35",
            "bubble-from": "3 105 161", "bubble-to": "30 64 175"
        },
        dark: {
            paper: "6 16 28", ink: "226 238 248", ash: "150 170 190", line: "28 48 68",
            abyss: "2 8 16", abyss2: "8 20 34",
            azure: "90 180 245", "azure-light": "150 210 250", "azure-deep": "30 100 190",
            mango: "245 166 35", "mango-dark": "214 141 15",
            teal: "45 185 195", coral: "240 120 90",
            "bubble-from": "3 105 161", "bubble-to": "30 64 175"
        }
    },
    savanna: {
        light: {
            paper: "251 247 240", ink: "43 29 18", ash: "103 85 68", line: "232 222 206",
            abyss: "28 18 10", abyss2: "44 30 18",
            azure: "196 120 48", "azure-light": "226 170 110", "azure-deep": "150 78 20",
            mango: "232 150 25", "mango-dark": "190 115 10",
            teal: "20 110 88", coral: "182 58 32",
            "bubble-from": "158 80 22", "bubble-to": "120 53 15"
        },
        dark: {
            paper: "22 16 10", ink: "245 236 224", ash: "176 160 142", line: "52 40 28",
            abyss: "12 8 4", abyss2: "30 22 14",
            azure: "224 150 80", "azure-light": "240 190 135", "azure-deep": "168 90 28",
            mango: "240 160 30", "mango-dark": "205 130 15",
            teal: "60 190 150", coral: "240 125 95",
            "bubble-from": "158 80 22", "bubble-to": "120 53 15"
        }
    },
    forest: {
        light: {
            paper: "244 249 244", ink: "14 36 24", ash: "74 96 82", line: "214 230 218",
            abyss: "6 24 14", abyss2: "12 38 24",
            azure: "52 160 100", "azure-light": "140 205 165", "azure-deep": "18 96 56",
            mango: "245 166 35", "mango-dark": "214 141 15",
            teal: "12 108 90", coral: "185 58 34",
            "bubble-from": "21 112 66", "bubble-to": "17 78 62"
        },
        dark: {
            paper: "8 18 12", ink: "228 244 232", ash: "150 175 158", line: "30 52 38",
            abyss: "3 10 6", abyss2: "10 24 16",
            azure: "80 195 130", "azure-light": "150 220 178", "azure-deep": "24 110 66",
            mango: "245 166 35", "mango-dark": "214 141 15",
            teal: "60 200 170", coral: "240 122 92",
            "bubble-from": "21 112 66", "bubble-to": "17 78 62"
        }
    },
    sunset: {
        light: {
            paper: "255 246 241", ink: "52 22 14", ash: "110 80 70", line: "240 222 212",
            abyss: "34 12 8", abyss2: "52 20 12",
            azure: "236 106 50", "azure-light": "246 168 124", "azure-deep": "176 62 12",
            mango: "245 170 40", "mango-dark": "214 141 15",
            teal: "20 112 100", coral: "184 48 40",
            "bubble-from": "190 64 20", "bubble-to": "150 30 60"
        },
        dark: {
            paper: "24 12 10", ink: "252 238 230", ash: "186 156 146", line: "58 34 28",
            abyss: "14 6 4", abyss2: "34 16 12",
            azure: "246 130 76", "azure-light": "250 184 146", "azure-deep": "184 70 20",
            mango: "245 170 40", "mango-dark": "214 141 15",
            teal: "60 196 176", coral: "244 128 100",
            "bubble-from": "190 64 20", "bubble-to": "150 30 60"
        }
    },
    contrast: {
        light: {
            paper: "255 255 255", ink: "0 0 0", ash: "64 64 64", line: "90 90 90",
            abyss: "0 0 0", abyss2: "20 20 20",
            azure: "0 70 190", "azure-light": "120 170 255", "azure-deep": "0 40 160",
            mango: "255 190 0", "mango-dark": "200 140 0",
            teal: "0 90 78", coral: "170 30 10",
            "bubble-from": "0 40 160", "bubble-to": "0 30 120"
        },
        dark: {
            paper: "0 0 0", ink: "255 255 255", ash: "214 214 214", line: "130 130 130",
            abyss: "0 0 0", abyss2: "18 18 18",
            azure: "120 180 255", "azure-light": "170 210 255", "azure-deep": "20 70 200",
            mango: "255 200 0", "mango-dark": "220 160 0",
            teal: "70 220 190", coral: "255 140 110",
            "bubble-from": "0 40 160", "bubble-to": "0 30 120"
        }
    }
};

export const PALETTE_KEYS = Object.keys(PALETTE_DATA);

// Token pairs that must reach WCAG AA (4.5:1, normal text). `fg`/`bg` are token
// names; "frost" resolves to FROST. Reason is shown in the test failure.
// mode: "both" | "light" | "dark".
export const CONTRAST_PAIRS = [
    { fg: "ink", bg: "paper", mode: "both", why: "body text" },
    { fg: "ash", bg: "paper", mode: "both", why: "secondary text, timestamps" },
    { fg: "teal", bg: "paper", mode: "both", why: "text-teal links and actions" },
    { fg: "coral", bg: "paper", mode: "both", why: "error text" },
    { fg: "azure-deep", bg: "paper", mode: "light", why: "links on light" },
    { fg: "azure-light", bg: "paper", mode: "dark", why: "links on dark" },
    { fg: "frost", bg: "azure-deep", mode: "both", why: "primary filled buttons" },
    { fg: "abyss", bg: "mango", mode: "both", why: "call-to-action buttons (text-abyss)" },
    { fg: "frost", bg: "abyss", mode: "both", why: "header and footer" },
    { fg: "frost", bg: "coral", mode: "light", why: "discount and danger badges" },
    { fg: "frost", bg: "teal", mode: "light", why: "teal badges" },
    { fg: "abyss", bg: "teal", mode: "dark", why: "teal badges (dark palettes switch badge text to abyss)" },
    { fg: "frost", bg: "bubble-from", mode: "both", why: "my chat bubble, gradient start" },
    { fg: "frost", bg: "bubble-to", mode: "both", why: "my chat bubble, gradient end" }
];
