// Phase 4: pure particle maths for the holiday layer. No DOM, no React, so it
// is cheap to unit test and the animation loop in HolidayLayer.jsx stays small.
//
// Every list here has a hard cap. Nothing in this file ever grows without
// bound, whatever the screen size or how long the tab stays open.

export const MAX_SNOWFLAKES = 70;
export const MAX_SNOWFLAKES_SMALL = 36;
export const SMALL_SCREEN_PX = 640;
export const MAX_BURST_PARTICLES = 140;
export const SPARKLE_COUNT = 10;

export const SNOW_COLORS = {
    dark: { fill: "rgba(255,255,255,0.85)", stroke: null },
    // White on a white page is invisible, so in light mode each flake gets a
    // soft blue-grey edge.
    light: { fill: "rgba(255,255,255,0.95)", stroke: "rgba(90,120,160,0.5)" }
};

// Warm gold first, with a few accents. No white: it would vanish in light mode.
export const BURST_COLORS = ["#E9B824", "#F4C430", "#F59E0B", "#EF6F5E", "#4F8DF7", "#2DB5A0"];

const rand = (min, max, rnd = Math.random) => min + rnd() * (max - min);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export const snowCountFor = (width, height) => {
    const cap = width < SMALL_SCREEN_PX ? MAX_SNOWFLAKES_SMALL : MAX_SNOWFLAKES;
    return clamp(Math.round((width * height) / 28000), 20, cap);
};

// Realism: every flake has a depth `z` (0 = far, 1 = near). Far flakes are
// small, slow, faint and sway little; near flakes are bigger, faster and
// brighter. A few near flakes are drawn as six-armed crystals that slowly
// tumble. `wind` (px/s, can be negative) is a shared slow gust applied to all
// flakes, scaled by depth, so the whole sheet drifts together like real snow.
export const CRYSTAL_MIN_R = 2.6;

export const createSnowflake = (width, height, rnd = Math.random, fromTop = false) => {
    const z = rnd() ** 1.4; // more far flakes than near ones
    const r = 0.9 + z * 2.9; // 0.9 .. 3.8
    return {
        x: rnd() * width,
        y: fromTop ? -r * 2 : rnd() * height,
        z,
        r,
        vy: 14 + z * 40 + rand(0, 8, rnd),
        amp: 4 + z * 18 + rand(0, 4, rnd),
        phase: rnd() * Math.PI * 2,
        alpha: 0.35 + z * 0.6,
        crystal: r >= CRYSTAL_MIN_R && rnd() < 0.45,
        rot: rnd() * Math.PI,
        vrot: rand(-0.9, 0.9, rnd)
    };
};

export const createSnow = (width, height, rnd = Math.random) =>
    Array.from({ length: snowCountFor(width, height) }, () => createSnowflake(width, height, rnd));

// Slow, smooth wind in px/s for time `t` (seconds): a gentle base drift plus
// an occasional stronger gust. Pure, so it is easy to test.
export const windAt = (t) => Math.sin(t * 0.17) * 10 + Math.max(0, Math.sin(t * 0.05 + 1.3)) * Math.sin(t * 0.9) * 14;

// dt in seconds. Flakes that fall off the bottom re-enter at the top.
export const stepSnow = (flakes, dt, width, height, rnd = Math.random, wind = 0) => {
    for (let i = 0; i < flakes.length; i += 1) {
        const f = flakes[i];
        f.phase += dt * (0.5 + f.z * 0.6);
        f.y += f.vy * dt;
        f.x += (Math.sin(f.phase) * f.amp + wind * (0.35 + f.z)) * dt;
        f.rot += (f.vrot || 0) * dt;
        if (f.y > height + f.r * 2) {
            flakes[i] = createSnowflake(width, height, rnd, true);
        } else if (f.x < -10) {
            f.x = width + 10;
        } else if (f.x > width + 10) {
            f.x = -10;
        }
    }
};

// One burst: sparks (round) and confetti (small rectangles). `room` is how many
// more particles the cap still allows, so the total never exceeds it.
export const createBurst = (width, height, room, rnd = Math.random) => {
    const count = Math.min(Math.max(0, room), Math.round(rand(22, 30, rnd)));
    const cx = rand(width * 0.15, width * 0.85, rnd);
    const cy = rand(height * 0.15, height * 0.5, rnd);
    const color = BURST_COLORS[Math.floor(rnd() * BURST_COLORS.length)];
    const particles = [];
    for (let i = 0; i < count; i += 1) {
        const angle = (i / count) * Math.PI * 2 + rand(-0.15, 0.15, rnd);
        const speed = rand(60, 150, rnd);
        const confetti = rnd() < 0.4;
        particles.push({
            x: cx,
            y: cy,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 0,
            ttl: rand(1.1, 1.8, rnd),
            size: confetti ? rand(3, 5, rnd) : rand(1.4, 2.4, rnd),
            confetti,
            rot: rnd() * Math.PI,
            vrot: rand(-6, 6, rnd),
            // Most particles share the burst colour; some take a neighbour's.
            color: rnd() < 0.7 ? color : BURST_COLORS[Math.floor(rnd() * BURST_COLORS.length)]
        });
    }
    return particles;
};

const GRAVITY = 90;

// Returns the particles still alive (same array, filtered in place).
export const stepBurst = (particles, dt) => {
    const drag = 0.985 ** (dt * 60);
    let write = 0;
    for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        p.life += dt;
        if (p.life >= p.ttl) continue;
        p.vx *= drag;
        p.vy = p.vy * drag + GRAVITY * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;
        particles[write] = p;
        write += 1;
    }
    particles.length = write;
    return particles;
};

export const createSparkles = (width, height, rnd = Math.random) =>
    Array.from({ length: SPARKLE_COUNT }, () => ({
        x: rnd() * width,
        y: rnd() * height,
        size: rand(4, 8, rnd),
        phase: rnd() * Math.PI * 2,
        speed: rand(0.6, 1.4, rnd)
    }));

// ---------------------------------------------------------------------------
// Phase 2: fireworks. Rockets climb, burst into sparks, and the sparks fall
// with a short trail (each spark remembers its previous position, so a trail
// is one line segment, not a history array). Pure maths, no DOM.
//
// Budgets:
//   - `ambient`  the gentle show behind the New Year theme (HolidayLayer)
//   - `show`     the full-screen celebration overlay
// Both are scaled down on phones and on low-end devices, and again at
// run time when the frame rate drops (see nextQualityScale).
// ---------------------------------------------------------------------------

export const FIREWORK_BUDGET = { ambient: 110, show: 320 };
export const MAX_ROCKETS = { ambient: 2, show: 6 };
export const FIREWORK_COLORS = ["#E9B824", "#F4C430", "#F59E0B", "#EF6F5E", "#4F8DF7", "#2DB5A0", "#C77DFF"];
// The overlay sits on a dark backdrop, so white and pale tones read well there.
export const SHOW_EXTRA_COLORS = ["#FFFFFF", "#FFE9A8", "#9AD8FF"];
export const FIREWORK_STYLES = ["peony", "ring", "willow"];
const LOW_END_FACTOR = 0.5;
const SMALL_SCREEN_FACTOR = 0.6;
const MIN_BUDGET = 24;

// Hardware hints, only used to pick a smaller starting budget. Missing
// values (Safari, Firefox) count as "not low end".
export const isLowEndDevice = (nav = typeof navigator !== "undefined" ? navigator : {}) => {
    const cores = Number(nav.hardwareConcurrency);
    const memory = Number(nav.deviceMemory);
    return (Number.isFinite(cores) && cores > 0 && cores <= 4) || (Number.isFinite(memory) && memory > 0 && memory <= 2);
};

// Maximum number of live sparks.
export const fireworkBudget = ({ intensity = "ambient", width = 1280, lowEnd = false, scale = 1 } = {}) => {
    const base = FIREWORK_BUDGET[intensity] ?? FIREWORK_BUDGET.ambient;
    const size = width < SMALL_SCREEN_PX ? SMALL_SCREEN_FACTOR : 1;
    const device = lowEnd ? LOW_END_FACTOR : 1;
    return Math.max(MIN_BUDGET, Math.round(base * size * device * clamp(scale, 0.3, 1)));
};

// Frame-rate governor: the loop feeds in a smoothed frame time (seconds) and
// gets back the quality scale to use. Below ~38 fps the scale drops by 30%
// (floor 0.3); it climbs back slowly once frames are comfortably fast.
export const SLOW_FRAME_S = 0.026;
export const FAST_FRAME_S = 0.019;
export const nextQualityScale = (scale, avgFrameSeconds) => {
    if (avgFrameSeconds > SLOW_FRAME_S) return Math.max(0.3, Math.round(scale * 0.7 * 100) / 100);
    if (avgFrameSeconds < FAST_FRAME_S && scale < 1) return Math.min(1, Math.round((scale + 0.1) * 100) / 100);
    return scale;
};

export const createFireworksState = (intensity = "ambient") => ({
    intensity,
    rockets: [],
    sparks: [],
    nextLaunchIn: intensity === "show" ? 0.15 : 0.8
});

const pickColor = (intensity, rnd) => {
    const pool = intensity === "show" ? FIREWORK_COLORS.concat(SHOW_EXTRA_COLORS) : FIREWORK_COLORS;
    return pool[Math.floor(rnd() * pool.length)];
};

export const createRocket = (width, height, intensity = "ambient", rnd = Math.random) => {
    const targetY = rand(height * 0.14, height * (intensity === "show" ? 0.45 : 0.4), rnd);
    const speed = rand(height * 0.55, height * 0.8, rnd);
    return {
        x: rand(width * 0.12, width * 0.88, rnd),
        y: height + 4,
        vx: rand(-14, 14, rnd),
        vy: -speed,
        fuse: (height - targetY) / speed,
        life: 0,
        color: pickColor(intensity, rnd),
        style: FIREWORK_STYLES[Math.floor(rnd() * FIREWORK_STYLES.length)]
    };
};

// Sparks for one explosion; never more than `room`.
export const explodeRocket = (rocket, room, intensity = "ambient", rnd = Math.random) => {
    const count = Math.min(Math.max(0, Math.floor(room)), Math.round(rand(34, 52, rnd)));
    const sparks = [];
    for (let i = 0; i < count; i += 1) {
        const angle = (i / count) * Math.PI * 2 + rand(-0.08, 0.08, rnd);
        let speed = rand(70, 170, rnd);
        let ttl = rand(0.9, 1.5, rnd);
        let gravity = 70;
        if (rocket.style === "ring") speed = rand(125, 145, rnd);
        if (rocket.style === "willow") {
            speed = rand(45, 115, rnd);
            ttl = rand(1.8, 2.6, rnd);
            gravity = 120;
        }
        sparks.push({
            x: rocket.x,
            y: rocket.y,
            px: rocket.x,
            py: rocket.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 0,
            ttl,
            gravity,
            size: rand(1.2, 2.2, rnd),
            color: rnd() < 0.75 ? rocket.color : pickColor(intensity, rnd)
        });
    }
    return sparks;
};

// Advances everything by dt seconds (mutates `state`). `budget` caps live
// sparks, so the total never exceeds it however long the loop runs.
export const stepFireworks = (state, dt, { width, height, budget, rnd = Math.random }) => {
    const { intensity } = state;

    state.nextLaunchIn -= dt;
    const roomForLaunch = state.sparks.length < budget * 0.6 && state.rockets.length < (MAX_ROCKETS[intensity] ?? 2);
    if (state.nextLaunchIn <= 0) {
        if (roomForLaunch) state.rockets.push(createRocket(width, height, intensity, rnd));
        state.nextLaunchIn = intensity === "show" ? rand(0.35, 0.95, rnd) : rand(2.2, 4, rnd);
    }

    let keep = 0;
    for (let i = 0; i < state.rockets.length; i += 1) {
        const r = state.rockets[i];
        r.life += dt;
        r.x += r.vx * dt;
        r.y += r.vy * dt;
        if (r.life >= r.fuse) {
            const room = budget - state.sparks.length;
            if (room > 0) state.sparks.push(...explodeRocket(r, room, intensity, rnd));
            continue;
        }
        state.rockets[keep] = r;
        keep += 1;
    }
    state.rockets.length = keep;

    const drag = 0.985 ** (dt * 60);
    let write = 0;
    for (let i = 0; i < state.sparks.length; i += 1) {
        const s = state.sparks[i];
        s.life += dt;
        if (s.life >= s.ttl) continue;
        s.px = s.x;
        s.py = s.y;
        s.vx *= drag;
        s.vy = s.vy * drag + s.gravity * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        state.sparks[write] = s;
        write += 1;
    }
    state.sparks.length = write;
    return state;
};

