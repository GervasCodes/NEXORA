import { describe, it, expect } from "vitest";
import {
    FIREWORK_BUDGET, MAX_ROCKETS, createFireworksState, createRocket, explodeRocket, stepFireworks,
    fireworkBudget, nextQualityScale, isLowEndDevice, SLOW_FRAME_S, FAST_FRAME_S
} from "../../../src/components/holiday/particles";

// A repeatable "random": cycles through a fixed sequence.
const seeded = (seed = 7) => () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
};

describe("fireworks particles", () => {
    it("a rocket starts below the screen and its fuse matches the climb", () => {
        const r = createRocket(1000, 800, "show", seeded());
        expect(r.y).toBeGreaterThan(800);
        expect(r.vy).toBeLessThan(0);
        expect(r.x).toBeGreaterThanOrEqual(120);
        expect(r.x).toBeLessThanOrEqual(880);
        expect(r.fuse).toBeGreaterThan(0);
    });

    it("an explosion never exceeds the room it is given", () => {
        const rocket = createRocket(1000, 800, "show", seeded());
        expect(explodeRocket(rocket, 0, "show", seeded())).toHaveLength(0);
        expect(explodeRocket(rocket, 5, "show", seeded())).toHaveLength(5);
        expect(explodeRocket(rocket, 500, "show", seeded()).length).toBeLessThanOrEqual(52);
    });

    it("live sparks and rockets stay under their caps however long it runs", () => {
        for (const intensity of ["ambient", "show"]) {
            const state = createFireworksState(intensity);
            const budget = fireworkBudget({ intensity, width: 1280 });
            const rnd = seeded(3);
            let peak = 0;
            let peakRockets = 0;
            for (let i = 0; i < 60 * 120; i += 1) { // two minutes at 60 fps
                stepFireworks(state, 1 / 60, { width: 1280, height: 800, budget, rnd });
                peak = Math.max(peak, state.sparks.length);
                peakRockets = Math.max(peakRockets, state.rockets.length);
            }
            expect(peak).toBeLessThanOrEqual(budget);
            expect(peakRockets).toBeLessThanOrEqual(MAX_ROCKETS[intensity]);
            expect(peak).toBeGreaterThan(0); // it does actually fire
        }
    });

    it("sparks expire and the list shrinks back", () => {
        const state = createFireworksState("show");
        const rnd = seeded(5);
        for (let i = 0; i < 300; i += 1) stepFireworks(state, 1 / 60, { width: 800, height: 600, budget: 100, rnd });
        state.nextLaunchIn = 9999; // stop launching
        state.rockets.length = 0;
        for (let i = 0; i < 60 * 5; i += 1) stepFireworks(state, 1 / 60, { width: 800, height: 600, budget: 100, rnd });
        expect(state.sparks).toHaveLength(0);
    });
});

describe("budget and quality", () => {
    it("shows get more than ambient, phones and low-end devices get less, never below the floor", () => {
        expect(fireworkBudget({ intensity: "show" })).toBe(FIREWORK_BUDGET.show);
        expect(fireworkBudget({ intensity: "show" })).toBeGreaterThan(fireworkBudget({ intensity: "ambient" }));
        expect(fireworkBudget({ intensity: "show", width: 360 })).toBeLessThan(FIREWORK_BUDGET.show);
        expect(fireworkBudget({ intensity: "show", lowEnd: true })).toBe(FIREWORK_BUDGET.show / 2);
        expect(fireworkBudget({ intensity: "ambient", width: 360, lowEnd: true, scale: 0.3 })).toBeGreaterThanOrEqual(24);
    });

    it("drops quality on slow frames and recovers on fast ones", () => {
        expect(nextQualityScale(1, SLOW_FRAME_S + 0.01)).toBeCloseTo(0.7);
        expect(nextQualityScale(0.3, 0.1)).toBe(0.3);
        expect(nextQualityScale(0.5, FAST_FRAME_S - 0.005)).toBeCloseTo(0.6);
        expect(nextQualityScale(1, 0.016)).toBe(1);
        expect(nextQualityScale(0.7, 0.022)).toBe(0.7);
    });

    it("detects low-end hardware from cores or memory, and tolerates missing hints", () => {
        expect(isLowEndDevice({ hardwareConcurrency: 2 })).toBe(true);
        expect(isLowEndDevice({ hardwareConcurrency: 8, deviceMemory: 1 })).toBe(true);
        expect(isLowEndDevice({ hardwareConcurrency: 8, deviceMemory: 8 })).toBe(false);
        expect(isLowEndDevice({})).toBe(false);
    });
});
