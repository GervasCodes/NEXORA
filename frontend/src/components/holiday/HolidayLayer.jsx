import { useEffect, useRef } from "react";
import FireworksCanvas from "./FireworksCanvas";
import { createSnow, stepSnow, windAt } from "./particles";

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

// A soft round flake, drawn once per theme into a tiny offscreen canvas and
// then stamped with drawImage (much cheaper than a gradient per flake per
// frame). In light mode the rim is a pale blue-grey, because white snow on a
// white page would vanish.
const SPRITE = 32;
const makeSprite = (dark) => {
    const c = document.createElement("canvas");
    c.width = SPRITE;
    c.height = SPRITE;
    const g = c.getContext("2d");
    if (!g) return null;
    const grad = g.createRadialGradient(SPRITE / 2, SPRITE / 2, 0, SPRITE / 2, SPRITE / 2, SPRITE / 2);
    if (dark) {
        grad.addColorStop(0, "rgba(255,255,255,1)");
        grad.addColorStop(0.45, "rgba(255,255,255,0.85)");
        grad.addColorStop(1, "rgba(255,255,255,0)");
    } else {
        grad.addColorStop(0, "rgba(255,255,255,1)");
        grad.addColorStop(0.5, "rgba(255,255,255,0.95)");
        grad.addColorStop(0.78, "rgba(110,140,185,0.5)");
        grad.addColorStop(1, "rgba(110,140,185,0)");
    }
    g.fillStyle = grad;
    g.fillRect(0, 0, SPRITE, SPRITE);
    return c;
};

// Six-armed crystal with a small branch on each arm.
const drawCrystal = (ctx, f, dark) => {
    const R = f.r * 2.4;
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.rot);
    ctx.globalAlpha = f.alpha;
    ctx.strokeStyle = dark ? "rgba(255,255,255,0.95)" : "rgba(95,125,170,0.9)";
    ctx.lineWidth = 0.9;
    ctx.lineCap = "round";
    ctx.beginPath();
    for (let a = 0; a < 6; a += 1) {
        ctx.save();
        ctx.rotate((a * Math.PI) / 3);
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -R);
        ctx.moveTo(0, -R * 0.55);
        ctx.lineTo(R * 0.28, -R * 0.8);
        ctx.moveTo(0, -R * 0.55);
        ctx.lineTo(-R * 0.28, -R * 0.8);
        ctx.restore();
    }
    ctx.stroke();
    ctx.restore();
};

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

        let sprite = null;
        let spriteDark = null;
        let clock = 0;

        const drawSnow = () => {
            const dark = isDark();
            if (spriteDark !== dark || !sprite) {
                sprite = makeSprite(dark);
                spriteDark = dark;
            }
            for (const f of snow) {
                if (f.crystal) {
                    drawCrystal(ctx, f, dark);
                } else if (sprite) {
                    const d = f.r * 2.6;
                    ctx.globalAlpha = f.alpha;
                    ctx.drawImage(sprite, f.x - d / 2, f.y - d / 2, d, d);
                }
            }
            ctx.globalAlpha = 1;
        };

        const frame = (now) => {
            const dt = last ? Math.min((now - last) / 1000, MAX_DT) : 0;
            last = now;
            clock += dt;
            ctx.clearRect(0, 0, width, height);
            stepSnow(snow, dt, width, height, Math.random, windAt(clock));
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

