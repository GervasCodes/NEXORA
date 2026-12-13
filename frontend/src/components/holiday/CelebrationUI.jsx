import { useEffect, useRef, useState } from "react";
import { useLanguage } from "../../context/LanguageContext";
import FireworksCanvas from "./FireworksCanvas";
import { CELEBRATION_MS, formatCountdown } from "../../utils/celebration";

// Phase 2: what the New Year celebration draws. One lazy chunk, requested only
// when CelebrationMount decides something should be on screen (so visitors
// outside 31 Dec to 10 Jan never download it).
//
//   CelebrationOverlay  ~60 s full-screen show: fireworks, greeting, a short
//                       message from NEXORA that changes every few seconds,
//                       and a Skip button. No sound: no audio is created.
//   CelebrationBanner   a slim fixed pill: the countdown to midnight on
//                       31 Dec, or the static greeting for visitors on Data
//                       Saver / reduced motion (it never animates).

const MESSAGE_KEYS = ["holiday.celebration.msg1", "holiday.celebration.msg2", "holiday.celebration.msg3"];
const MESSAGE_STEP_MS = 12000;
const TICK_MS = 500;

const FOCUSABLE = "button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])";

export function CelebrationOverlay({ year, durationMs = CELEBRATION_MS, onClose }) {
    const { t } = useLanguage();
    const rootRef = useRef(null);
    const skipRef = useRef(null);
    const closeRef = useRef(onClose);
    const [elapsed, setElapsed] = useState(0);

    useEffect(() => {
        closeRef.current = onClose;
    }, [onClose]);

    // Timing: one interval drives the progress bar and the message rotation;
    // the overlay closes itself when the time is up.
    useEffect(() => {
        const startedAt = Date.now();
        const id = setInterval(() => {
            const spent = Date.now() - startedAt;
            setElapsed(Math.min(spent, durationMs));
            if (spent >= durationMs) closeRef.current?.();
        }, TICK_MS);
        return () => clearInterval(id);
    }, [durationMs]);

    // Focus: move into the dialog, give it back on close, lock page scroll.
    useEffect(() => {
        const previous = document.activeElement;
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        skipRef.current?.focus();
        return () => {
            document.body.style.overflow = overflow;
            if (previous && typeof previous.focus === "function") previous.focus();
        };
    }, []);

    // Escape closes; Tab stays inside the dialog (it has two buttons). Listening
    // on the document keeps the dialog element itself free of key handlers.
    useEffect(() => {
        const onKeyDown = (event) => {
            if (event.key === "Escape") {
                event.stopPropagation();
                closeRef.current?.();
                return;
            }
            if (event.key !== "Tab") return;
            const items = Array.from(rootRef.current?.querySelectorAll(FOCUSABLE) || []);
            if (!items.length) return;
            const first = items[0];
            const lastItem = items[items.length - 1];
            const active = document.activeElement;
            if (!rootRef.current?.contains(active)) {
                event.preventDefault();
                first.focus();
            } else if (event.shiftKey && active === first) {
                event.preventDefault();
                lastItem.focus();
            } else if (!event.shiftKey && active === lastItem) {
                event.preventDefault();
                first.focus();
            }
        };
        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, []);

    const messageIndex = Math.floor(elapsed / MESSAGE_STEP_MS) % MESSAGE_KEYS.length;
    const progress = durationMs > 0 ? elapsed / durationMs : 1;

    return (
        <div
            ref={rootRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="nx-celebration-title"
            data-testid="celebration-overlay"
            className="fixed inset-0 z-[var(--z-feed)] flex items-center justify-center bg-abyss/90 text-frost px-6 animate-fade-in"
        >
            <FireworksCanvas intensity="show" layer="celebration" zIndex={0} />

            <button
                ref={skipRef}
                type="button"
                onClick={onClose}
                aria-label={t("holiday.celebration.skipLabel")}
                className="absolute top-4 right-4 z-10 inline-flex items-center gap-2 rounded-full border border-frost/40 bg-abyss/60 px-4 py-2 text-sm font-medium text-frost hover:bg-frost/15 focus-ring"
            >
                {t("holiday.celebration.skip")}
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" />
                </svg>
            </button>

            <div className="relative z-10 max-w-xl text-center">
                <h2
                    id="nx-celebration-title"
                    className="font-display text-4xl sm:text-6xl font-bold tracking-tight animate-scale-in"
                    style={{ color: "#E9B824", textShadow: "0 2px 24px rgba(233,184,36,0.45)" }}
                >
                    {t("holiday.greeting.newyear", { year })}
                </h2>
                <p className="mt-3 text-sm uppercase tracking-widest text-frost/70">{t("holiday.celebration.from")}</p>
                <p
                    key={messageIndex}
                    aria-live="polite"
                    className="mt-8 min-h-[3.5rem] text-lg sm:text-xl text-frost/95 animate-fade-in"
                >
                    {t(MESSAGE_KEYS[messageIndex], { year, previousYear: year - 1 })}
                </p>
                <button
                    type="button"
                    onClick={onClose}
                    className="mt-8 rounded-full bg-mango px-6 py-3 text-sm font-semibold text-abyss hover:bg-mango-dark focus-ring"
                >
                    {t("common.startShopping")}
                </button>
            </div>

            <div className="absolute bottom-0 left-0 right-0 h-1 bg-frost/10" aria-hidden="true">
                <div
                    className="h-full origin-left bg-mango"
                    style={{ transform: `scaleX(${progress})`, transition: `transform ${TICK_MS}ms linear` }}
                />
            </div>
        </div>
    );
}

function Sparkle() {
    return (
        <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="#E9B824" aria-hidden="true">
            <path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z" />
        </svg>
    );
}

// kind "countdown": remainingMs counts down to midnight. kind "greeting": static.
export function CelebrationBanner({ kind, year, remainingMs = 0, onClose }) {
    const { t } = useLanguage();
    const text = kind === "countdown"
        ? t("holiday.celebration.countdown", { year, time: formatCountdown(remainingMs) })
        : t("holiday.celebration.banner", { year });

    return (
        <div
            role={kind === "countdown" ? "timer" : "status"}
            aria-live={kind === "countdown" ? "off" : "polite"}
            data-testid={`celebration-banner-${kind}`}
            className="fixed left-1/2 -translate-x-1/2 bottom-20 md:bottom-4 z-[var(--z-banner)] max-w-[92vw] flex items-center gap-2 rounded-full border border-mango/50 bg-abyss text-frost pl-3 pr-1 py-1 text-sm shadow-lg"
        >
            <Sparkle />
            <span className="truncate tabular-nums">{text}</span>
            <button
                type="button"
                onClick={onClose}
                aria-label={t("holiday.celebration.bannerClose")}
                className="w-8 h-8 inline-flex items-center justify-center rounded-full text-frost/80 hover:bg-frost/15 focus-ring"
            >
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" />
                </svg>
            </button>
        </div>
    );
}
