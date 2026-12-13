import { describe, it, expect, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import useKeyboardViewport, { readViewport } from "../../src/hooks/useKeyboardViewport";

function mockViewport(vv) {
    const listeners = {};
    const fake = {
        ...vv,
        addEventListener: (type, fn) => { listeners[type] = fn; },
        removeEventListener: (type) => { delete listeners[type]; }
    };
    Object.defineProperty(window, "visualViewport", { value: fake, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    return { fake, listeners };
}

afterEach(() => {
    Object.defineProperty(window, "visualViewport", { value: undefined, configurable: true });
});

describe("readViewport", () => {
    it("reports no keyboard without the Visual Viewport API", () => {
        Object.defineProperty(window, "visualViewport", { value: undefined, configurable: true });
        expect(readViewport().keyboardOpen).toBe(false);
    });
    it("detects a keyboard when the visual viewport is much shorter than the window", () => {
        mockViewport({ height: 480, offsetTop: 0 });
        expect(readViewport()).toEqual({ keyboardOpen: true, height: 480, offsetTop: 0 });
    });
    it("ignores small changes such as a collapsing address bar", () => {
        mockViewport({ height: 760, offsetTop: 0 });
        expect(readViewport().keyboardOpen).toBe(false);
    });
});

describe("useKeyboardViewport", () => {
    it("updates when the keyboard opens and cleans up its listeners", async () => {
        const { fake, listeners } = mockViewport({ height: 800, offsetTop: 0 });
        const { result, unmount } = renderHook(() => useKeyboardViewport());
        expect(result.current.keyboardOpen).toBe(false);

        fake.height = 450;
        await act(async () => {
            listeners.resize();
            await new Promise((r) => requestAnimationFrame(r));
        });
        expect(result.current).toMatchObject({ keyboardOpen: true, height: 450 });

        unmount();
        expect(listeners.resize).toBeUndefined();
        expect(listeners.scroll).toBeUndefined();
    });
});
