import { useEffect, useRef } from "react";
import {
    createFireworksState,
    createSparkles,
    fireworkBudget,
    isLowEndDevice,
    nextQualityScale,
    stepFireworks
} from "./particles";

// Phase 2: one fixed canvas of fireworks, used twice:
//   intensity="ambient"  the quiet show behind the New Year theme (HolidayLayer)
//   intensity="show"     the full-screen celebration (CelebrationOverlay)
//
// pointer-events: none, aria-hidden, no layout effect. The loop pauses while
// the tab is hidden, stops on unmount, caps live sparks (see particles.js) and
// lowers its own budget if the device cannot hold ~40 fps. Sound: none.

const MAX_DT = 0.05; // seconds; a long pause must not make particles jump
const MAX_DPR = 1.5;
const GOLD = "#E9B824";
const GOVERNOR_WINDOW = 30; // frames between quality checks

const drawStar = (ctx, x, y, size) => {
    const s = size;
    const i = size * 0.28;
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.lineTo(x + i, y - i);
    ctx.lineTo(x + s, y);
    ctx.lineTo(x + i, y + i);
    ctx.lineTo(x, y + s);
    ctx.lineTo(x - i, y + i);
    ctx.lineTo(x - s, y);
    ctx.lineTo(x - i, y - i);
    ctx.closePath();
    ctx.fill();
};

export default function FireworksCanvas({ intensity = "ambient", sparkles = false, layer = "newyear", zIndex = 35 }) {
    const canvasRef = useRef(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext?.("2d");
        if (!canvas || !ctx) return undefined;

        const lowEnd = isLowEndDevice();
        const state = createFireworksState(intensity);
        let width = 0;
        let height = 0;
        let raf = 0;
        let last = 0;
        let clock = 0;
        let stars = [];
        let scale = 1;
        let budget = fireworkBudget({ intensity, width: 1280, lowEnd });
        let avg = 0;
        let frames = 0;

        const resize = () => {
            width = window.innerWidth;
            height = window.innerHeight;
            const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
            canvas.width = Math.round(width * dpr);
            canvas.height = Math.round(height * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            budget = fireworkBudget({ intensity, width, lowEnd, scale });
            if (sparkles) stars = createSparkles(width, height);
        };

        const draw = () => {
            if (sparkles) {
                ctx.fillStyle = GOLD;
                for (const s of stars) {
                    ctx.globalAlpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(clock * s.speed + s.phase));
                    drawStar(ctx, s.x, s.y, s.size);
                }
            }

            ctx.lineCap = "round";
            for (const r of state.rockets) {
                ctx.globalAlpha = 0.9;
                ctx.strokeStyle = r.color;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(r.x - r.vx * 0.05, r.y - r.vy * 0.05);
                ctx.lineTo(r.x, r.y);
                ctx.stroke();
            }
            for (const p of state.sparks) {
                const fade = 1 - p.life / p.ttl;
                ctx.globalAlpha = Math.max(0, fade * fade);
                ctx.strokeStyle = p.color;
                ctx.lineWidth = p.size;
                ctx.beginPath();
                ctx.moveTo(p.px, p.py);
                ctx.lineTo(p.x, p.y);
                ctx.stroke();
            }
            ctx.globalAlpha = 1;
        };

        // Called about twice a second: if frames are slow, shrink the budget.
        const govern = (rawDt) => {
            avg = avg ? avg * 0.9 + rawDt * 0.1 : rawDt;
            frames += 1;
            if (frames < GOVERNOR_WINDOW) return;
            frames = 0;
            const next = nextQualityScale(scale, avg);
            if (next !== scale) {
                scale = next;
                budget = fireworkBudget({ intensity, width, lowEnd, scale });
            }
        };

        const frame = (now) => {
            const rawDt = last ? (now - last) / 1000 : 0;
            const dt = Math.min(rawDt, MAX_DT);
            last = now;
            clock += dt;
            if (rawDt > 0 && rawDt < 0.25) govern(rawDt);
            ctx.clearRect(0, 0, width, height);
            stepFireworks(state, dt, { width, height, budget });
            draw();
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
    }, [intensity, sparkles]);

    return (
        <canvas
            ref={canvasRef}
            aria-hidden="true"
            data-holiday-layer={layer}
            data-fireworks={intensity}
            className="pointer-events-none fixed inset-0 w-full h-full"
            style={{ zIndex }}
        />
    );
}
