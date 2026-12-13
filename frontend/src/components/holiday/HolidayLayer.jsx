import { useEffect, useRef } from "react";
import FireworksCanvas from "./FireworksCanvas";
import { SNOW_COLORS, createSnow, stepSnow } from "./particles";

// Phase 4: the full-page animation. Loaded lazily by HolidayMount only when
// the theme is visible, so it costs nothing for everyone else.
//
//   christmas -> soft falling snow
//   newyear   -> gentle fireworks plus slow gold sparkles (FireworksCanvas,
//                "ambient" budget; Phase 2 replaced the old confetti bursts)
//
// One fixed canvas, pointer-events: none (it never receives a click or a
// touch), sitting under the sticky header and far under dialogs. It does not
// take part in layout, so nothing shifts. The loop stops while the tab is
// hidden and stops for good on unmount.

const MAX_DT = 0.05; // seconds; a long pause must not make particles jump
const MAX_DPR = 1.5;

const isDark = () => document.documentElement.classList.contains("dark");

export default function HolidayLayer({ mode }) {
    if (mode === "newyear") return <FireworksCanvas intensity="ambient" sparkles layer="newyear" />;
    return <SnowLayer />;
}

function SnowLayer() {
    const mode = "christmas";
    const canvasRef = useRef(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext?.("2d");
        if (!canvas || !ctx) return undefined;

        let width = 0;
        let height = 0;
        let dpr = 1;
        let raf = 0;
        let last = 0;
        let snow = [];

        const resize = () => {
            width = window.innerWidth;
            height = window.innerHeight;
            dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
            canvas.width = Math.round(width * dpr);
            canvas.height = Math.round(height * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            snow = createSnow(width, height);
        };

        const drawSnow = () => {
            const colors = isDark() ? SNOW_COLORS.dark : SNOW_COLORS.light;
            ctx.fillStyle = colors.fill;
            if (colors.stroke) {
                ctx.strokeStyle = colors.stroke;
                ctx.lineWidth = 1;
            }
            for (const f of snow) {
                ctx.beginPath();
                ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
                ctx.fill();
                if (colors.stroke) ctx.stroke();
            }
        };

        const frame = (now) => {
            const dt = last ? Math.min((now - last) / 1000, MAX_DT) : 0;
            last = now;
            ctx.clearRect(0, 0, width, height);
            stepSnow(snow, dt, width, height);
            drawSnow();
            raf = requestAnimationFrame(frame);
        };

        const start = () => {
            if (raf) return;
            last = 0;
            raf = requestAnimationFrame(frame);
        };
        const stop = () => {
            if (raf) cancelAnimationFrame(raf);
            raf = 0;
        };
        const onVisibility = () => {
            if (document.hidden) stop();
            else start();
        };

        resize();
        window.addEventListener("resize", resize);
        document.addEventListener("visibilitychange", onVisibility);
        if (!document.hidden) start();

        return () => {
            stop();
            window.removeEventListener("resize", resize);
            document.removeEventListener("visibilitychange", onVisibility);
        };
    }, []);

    return (
        <canvas
            ref={canvasRef}
            aria-hidden="true"
            data-holiday-layer={mode}
            className="pointer-events-none fixed inset-0 w-full h-full"
            style={{ zIndex: 35 }}
        />
    );
}
