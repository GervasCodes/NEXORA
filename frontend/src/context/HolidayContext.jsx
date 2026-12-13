import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import api from "../api/client";
import { useDataSaver } from "./DataSaverContext";
import { useAuth } from "./AuthContext";
import { parseCelebration } from "../utils/celebration";

// Phase 4: tells the storefront whether to draw the Christmas / New Year
// theme. The on/off decision is made on the server (admin switch + dates +
// HOLIDAY_THEME_FORCE_OFF, see backend/src/modules/holidayTheme) and read
// from the public GET /holiday-theme endpoint, which returns only
// { active, mode }.
//
// This file stays tiny on purpose: it is in the first-load bundle, while
// everything that draws (HolidayLayer, header lights, the logo hat) is a
// separate lazy chunk that is only requested when `visible` is true.
//
// `visible` is what the UI should act on for the FULL animated theme. It is
// false when:
//   - the server says the theme is off (or the request failed),
//   - the visitor turned it off (remembered in localStorage),
//   - the device asks for reduced motion, or
//   - data saver is on.
//
// `lite` (Phase 0 decision): when the theme is live and wanted but the full
// version is suppressed for motion or data reasons, the visitor still gets a
// LIGHT static version - header lights / sparkles and the logo accent with no
// animation, and no canvas. Data Saver turns itself on automatically on
// 2G/3G and `saveData` connections, which is most mobile visitors in
// Tanzania, so without this most real visitors would never see anything.
// The cost is a few tiny SVG/CSS elements from the already-lazy header chunk;
// the heavy canvas layer is never downloaded. `suppressedBy` says why, so the
// toggle can show the reason.
//
// Admin-only control: ordinary visitors cannot turn the decorations off or on.
// What everyone sees is decided only by the admin (the server switch in Platform
// settings, plus device limits like reduced motion and Data Saver). `canControl`
// is true only for a signed-in admin, who gets the header toggle as a personal
// "hide it on my screen" switch; any dismissal saved earlier by a regular
// visitor is ignored. HolidayProvider therefore has to sit inside AuthProvider.
//
// Phase 2: the same endpoint also carries `celebration` during the New Year
// window (31 Dec countdown, 1-10 Jan celebration). It is parsed here (tiny) and
// acted on by CelebrationMount; `previewCelebration()` lets an admin replay it
// at any time from the Platform settings page.

const MODES = new Set(["christmas", "newyear"]);
const DISMISS_KEY = "nexora_holiday_dismissed";
const REFRESH_AFTER_MS = 15 * 60 * 1000;
const OFF = { active: false, mode: null };

// The year shown in the New Year greeting. From Dec 27 the greeting looks
// forward ("Happy New Year 2027"); from Jan 1 it is already that year.
export const seasonYear = (mode, now = new Date()) =>
    mode === "newyear" && now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();

// A dismissal belongs to one season, so turning off Christmas does not hide
// New Year, and does not hide next year's Christmas either.
export const seasonKey = (mode, now = new Date()) => `${mode}:${seasonYear(mode, now)}`;

const readDismissed = () => {
    try {
        return localStorage.getItem(DISMISS_KEY);
    } catch {
        return null;
    }
};

const writeDismissed = (value) => {
    try {
        if (value) localStorage.setItem(DISMISS_KEY, value);
        else localStorage.removeItem(DISMISS_KEY);
    } catch {
        /* storage unavailable (private mode): the choice lasts until reload */
    }
};

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

const readReducedMotion = () => {
    try {
        return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(REDUCED_MOTION_QUERY).matches;
    } catch {
        return false;
    }
};

function usePrefersReducedMotion() {
    const [reduced, setReduced] = useState(readReducedMotion);
    useEffect(() => {
        if (typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
        const mql = window.matchMedia(REDUCED_MOTION_QUERY);
        const onChange = () => setReduced(mql.matches);
        onChange();
        mql.addEventListener?.("change", onChange);
        return () => mql.removeEventListener?.("change", onChange);
    }, []);
    return reduced;
}

const idle = (fn) => {
    if (typeof window.requestIdleCallback === "function") {
        const id = window.requestIdleCallback(fn, { timeout: 3000 });
        return () => window.cancelIdleCallback?.(id);
    }
    const id = setTimeout(fn, 1200);
    return () => clearTimeout(id);
};

const noop = () => {};
const DEFAULT_VALUE = {
    active: false,
    mode: null,
    year: new Date().getFullYear(),
    dismissed: false,
    suppressed: false,
    suppressedBy: null,
    visible: false,
    lite: false,
    canControl: false,
    celebration: null,
    previewNonce: 0,
    previewCelebration: noop,
    dismiss: noop,
    restore: noop,
    toggle: noop
};

const HolidayContext = createContext(DEFAULT_VALUE);

export function HolidayProvider({ children }) {
    const [status, setStatus] = useState(OFF);
    const [celebration, setCelebration] = useState(null);
    const [previewNonce, setPreviewNonce] = useState(0);
    const [dismissedKey, setDismissedKey] = useState(readDismissed);
    const reducedMotion = usePrefersReducedMotion();
    const dataSaver = Boolean(useDataSaver()?.enabled);
    const canControl = useAuth()?.user?.role === "admin";

    // Ask the server once the browser is idle (never competes with the first
    // paint), and again when the tab comes back after a while so a theme an
    // admin switched on or off reaches long-open tabs.
    useEffect(() => {
        let cancelled = false;
        let lastFetch = 0;

        const load = async () => {
            lastFetch = Date.now();
            try {
                const res = await api.get("/holiday-theme");
                const data = res?.data?.data;
                if (cancelled) return;
                const on = Boolean(data?.active && MODES.has(data.mode));
                setStatus(on ? { active: true, mode: data.mode } : OFF);
                setCelebration(on ? parseCelebration(data.celebration) : null);
            } catch {
                /* decorative feature: keep whatever we had (off on first load) */
            }
        };

        const cancelIdle = idle(load);
        const onVisible = () => {
            if (document.visibilityState === "visible" && lastFetch && Date.now() - lastFetch > REFRESH_AFTER_MS) load();
        };
        document.addEventListener("visibilitychange", onVisible);

        return () => {
            cancelled = true;
            cancelIdle();
            document.removeEventListener("visibilitychange", onVisible);
        };
    }, []);

    const { active, mode } = status;
    const year = seasonYear(mode);
    const dismissed = canControl && active && dismissedKey === seasonKey(mode);
    const suppressed = reducedMotion || dataSaver;
    const visible = active && !dismissed && !suppressed;
    const lite = active && !dismissed && suppressed;
    const suppressedBy = reducedMotion ? "reducedMotion" : dataSaver ? "dataSaver" : null;

    const dismiss = useCallback(() => {
        if (!canControl || !mode) return;
        const key = seasonKey(mode);
        writeDismissed(key);
        setDismissedKey(key);
    }, [canControl, mode]);

    const restore = useCallback(() => {
        if (!canControl) return;
        writeDismissed(null);
        setDismissedKey(null);
    }, [canControl]);

    const toggle = useCallback(() => {
        if (visible || lite) dismiss();
        else restore();
    }, [visible, lite, dismiss, restore]);

    const previewCelebration = useCallback(() => setPreviewNonce((n) => n + 1), []);

    const value = useMemo(
        () => ({
            active, mode, year, dismissed, suppressed, suppressedBy, visible, lite, canControl,
            celebration, previewNonce, previewCelebration, dismiss, restore, toggle
        }),
        [active, mode, year, dismissed, suppressed, suppressedBy, visible, lite, canControl, celebration, previewNonce, previewCelebration, dismiss, restore, toggle]
    );

    return <HolidayContext.Provider value={value}>{children}</HolidayContext.Provider>;
}

export const useHoliday = () => useContext(HolidayContext);
