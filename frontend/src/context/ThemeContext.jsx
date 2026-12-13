import { createContext, useContext, useEffect, useState, useCallback, useMemo } from "react";

import {
    DEFAULT_PALETTE,
    PALETTE_STORAGE_KEY,
    applyPaletteToDocument,
    isValidPalette,
    readStoredPalette
} from "../utils/palettes";

const ThemeContext = createContext(null);

const STORAGE_KEY = "nexora_theme";
const VALID_THEMES = ["light", "dark", "system"];

const systemPrefersDark = () =>
    window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;

const resolveIsDark = (theme) => (theme === "system" ? systemPrefersDark() : theme === "dark");

const applyToDocument = (isDark) => {
    document.documentElement.classList.toggle("dark", isDark);
    document.documentElement.setAttribute("data-theme-mode", isDark ? "dark" : "light");
};

const loadStoredTheme = () => {
    const stored = localStorage.getItem(STORAGE_KEY);
    return VALID_THEMES.includes(stored) ? stored : "system";
};

export function ThemeProvider({ children }) {
    const [theme, setThemeState] = useState(loadStoredTheme);
    // Phase 6: named colour palette, independent of light/dark/system.
    const [palette, setPaletteState] = useState(readStoredPalette);

    useEffect(() => {
        applyPaletteToDocument(palette);
    }, [palette]);

    const setPalette = useCallback((next) => {
        if (!isValidPalette(next)) return;
        try {
            if (next === DEFAULT_PALETTE) localStorage.removeItem(PALETTE_STORAGE_KEY);
            else localStorage.setItem(PALETTE_STORAGE_KEY, next);
        } catch { /* storage blocked: still apply for this session */ }
        setPaletteState(next);
    }, []);

  
    useEffect(() => {
        applyToDocument(resolveIsDark(theme));
    }, [theme]);

   
    useEffect(() => {
        if (theme !== "system" || !window.matchMedia) return;

        const mql = window.matchMedia("(prefers-color-scheme: dark)");
        const handler = () => applyToDocument(resolveIsDark("system"));

        mql.addEventListener("change", handler);
        return () => mql.removeEventListener("change", handler);
    }, [theme]);

    const setTheme = useCallback((next) => {
        if (!VALID_THEMES.includes(next)) return;
        localStorage.setItem(STORAGE_KEY, next);
        setThemeState(next);
    }, []);

   
    const syncFromProfile = useCallback((profileTheme) => {
        if (!VALID_THEMES.includes(profileTheme)) return;
        if (localStorage.getItem(STORAGE_KEY)) return;
        setTheme(profileTheme);
    }, [setTheme]);

    const isDark = resolveIsDark(theme);
    const value = useMemo(
        () => ({ theme, setTheme, syncFromProfile, isDark, palette, setPalette }),
        [theme, setTheme, syncFromProfile, isDark, palette, setPalette]
    );

    return (
        <ThemeContext.Provider value={value}>
            {children}
        </ThemeContext.Provider>
    );
}

export const useTheme = () => useContext(ThemeContext);
