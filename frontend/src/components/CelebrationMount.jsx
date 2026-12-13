import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useHoliday, seasonYear } from "../context/HolidayContext";
import {
    CELEBRATION_MS,
    closeBanner,
    decideCelebration,
    hasPlayed,
    isBannerClosed,
    markPlayed
} from "../utils/celebration";

// Phase 2: decides when the New Year countdown and celebration appear.
// This shell is tiny and always mounted; everything that draws is a lazy chunk
// requested only when something is actually about to show.
//
// Rules (see utils/celebration.js decideCelebration):
//   31 Dec            countdown banner to midnight (platform time zone)
//   at midnight       full-screen celebration starts by itself if the app is open
//   1-10 Jan          otherwise plays once, on the first app open
//   once per device per year (localStorage key per year)
//   reduced motion / Data Saver   never the overlay: a static greeting banner
//   visitor turned the decorations off   nothing
//   the show waits (it is not lost) while the visitor is on the checkout page
// Sound is never used. The admin preview (previewCelebration in HolidayContext)
// replays it on demand and is not recorded as "played".

const loadUI = () => import("./holiday/CelebrationUI");
const Overlay = lazy(() => loadUI().then((m) => ({ default: m.CelebrationOverlay })));
const Banner = lazy(() => loadUI().then((m) => ({ default: m.CelebrationBanner })));

export default function CelebrationMount() {
    const { celebration, suppressed, suppressedBy, dismissed, previewNonce } = useHoliday();
    const [, setTick] = useState(0);
    const [playing, setPlaying] = useState(null); // { year, durationMs, preview } | null
    const [previewBanner, setPreviewBanner] = useState(null); // static preview for reduced motion
    const [bannerClosedYear, setBannerClosedYear] = useState(null);
    const [countdownHidden, setCountdownHidden] = useState(false);
    const handledPreview = useRef(0);
    const { pathname } = useLocation();
    const atCheckout = pathname.startsWith("/checkout");

    const nowMs = Date.now() + (celebration?.offsetMs || 0);
    const year = celebration?.year;
    const played = year ? hasPlayed(year) : false;
    const bannerClosed = year ? bannerClosedYear === year || isBannerClosed(year) : false;

    const decision = decideCelebration({ celebration, nowMs, played, suppressed, dismissed, bannerClosed });

    // Re-evaluate every second while counting down (and when the tab returns,
    // because timers in hidden tabs are throttled).
    useEffect(() => {
        if (decision !== "countdown") return undefined;
        const id = setInterval(() => setTick((n) => n + 1), 1000);
        const onVisible = () => {
            if (document.visibilityState === "visible") setTick((n) => n + 1);
        };
        document.addEventListener("visibilitychange", onVisible);
        return () => {
            clearInterval(id);
            document.removeEventListener("visibilitychange", onVisible);
        };
    }, [decision]);

    // Start the show: only while the tab is visible, and mark the year as
    // played the moment it starts so a reload or a second tab does not repeat it.
    useEffect(() => {
        if (decision !== "play" || playing || atCheckout) return undefined;
        const start = () => {
            markPlayed(celebration.year);
            setPlaying({ year: celebration.year, durationMs: celebration.durationMs || CELEBRATION_MS, preview: false });
        };
        if (document.visibilityState === "visible") {
            start();
            return undefined;
        }
        const onVisible = () => {
            if (document.visibilityState === "visible") {
                document.removeEventListener("visibilitychange", onVisible);
                start();
            }
        };
        document.addEventListener("visibilitychange", onVisible);
        return () => document.removeEventListener("visibilitychange", onVisible);
    }, [decision, playing, celebration, atCheckout]);

    // Reduced motion or Data Saver turning on mid-show ends it.
    useEffect(() => {
        if (suppressed && playing && !playing.preview) setPlaying(null);
    }, [suppressed, playing]);

    // Admin preview. Ignores the server status, the dates and the once-per-year
    // memory, but still respects reduced motion (static banner instead).
    useEffect(() => {
        if (!previewNonce || previewNonce === handledPreview.current) return;
        handledPreview.current = previewNonce;
        const previewYear = celebration?.year || seasonYear("newyear");
        if (suppressedBy === "reducedMotion") {
            setPreviewBanner({ year: previewYear });
        } else {
            setPlaying({ year: previewYear, durationMs: celebration?.durationMs || CELEBRATION_MS, preview: true });
        }
    }, [previewNonce, celebration, suppressedBy]);

    const closeOverlay = useCallback(() => setPlaying(null), []);

    if (playing) {
        return (
            <Suspense fallback={null}>
                <Overlay year={playing.year} durationMs={playing.durationMs} onClose={closeOverlay} />
            </Suspense>
        );
    }

    if (previewBanner) {
        return (
            <Suspense fallback={null}>
                <Banner kind="greeting" year={previewBanner.year} onClose={() => setPreviewBanner(null)} />
            </Suspense>
        );
    }

    if (decision === "countdown" && !countdownHidden) {
        return (
            <Suspense fallback={null}>
                <Banner
                    kind="countdown"
                    year={year}
                    remainingMs={celebration.startsAtMs - nowMs}
                    onClose={() => setCountdownHidden(true)}
                />
            </Suspense>
        );
    }

    if (decision === "greeting") {
        return (
            <Suspense fallback={null}>
                <Banner
                    kind="greeting"
                    year={year}
                    onClose={() => {
                        closeBanner(year);
                        setBannerClosedYear(year);
                    }}
                />
            </Suspense>
        );
    }

    return null;
}
