import { useEffect, useRef, useState } from "react";
import ThemePicker from "./ThemePicker";
import { useLanguage } from "../context/LanguageContext";

// Header popover that holds the ThemePicker (desktop navbar). Closes on Escape and outside click.
export default function ThemeMenu({ className = "" }) {
    const [open, setOpen] = useState(false);
    const wrapRef = useRef(null);
    const { t } = useLanguage();

    useEffect(() => {
        if (!open) return undefined;
        const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
        const onDown = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); };
        document.addEventListener("keydown", onKey);
        document.addEventListener("mousedown", onDown);
        return () => {
            document.removeEventListener("keydown", onKey);
            document.removeEventListener("mousedown", onDown);
        };
    }, [open]);

    return (
        <div ref={wrapRef} className={`relative ${className}`}>
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-label={t("theme.menuLabel")}
                aria-expanded={open}
                aria-haspopup="dialog"
                className="flex items-center justify-center w-10 h-10 rounded-lg text-frost/75 hover:text-azure-light hover:bg-frost/10 transition-all duration-150 focus-ring"
            >
                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 2-2 0-1.5-1-1.7-1-3 0-1.2 1-2 2.2-2H17a4 4 0 0 0 4-4c0-3.9-4-7-9-7Z" />
                    <circle cx="7.5" cy="11" r="1" /><circle cx="10" cy="7" r="1" /><circle cx="15" cy="7.5" r="1" />
                </svg>
            </button>
            {open && (
                <div role="dialog" aria-label={t("theme.menuLabel")} className="absolute right-0 top-full mt-2 w-72 max-w-[calc(100vw-1rem)] rounded-xl bg-paper text-ink border border-line elevation-2 p-4 z-[var(--z-nav)]">
                    <ThemePicker />
                </div>
            )}
        </div>
    );
}
