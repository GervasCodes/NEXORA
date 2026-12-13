import { useEffect, useState } from "react";

// A phone keyboard shrinks the VISUAL viewport but not the layout viewport
// (iOS Safari always, Chrome Android by default), so a "100dvh" screen
// ends up with its composer hidden behind the keyboard. This reports the
// visual viewport's height/offset so the screen can fit what is visible.
//
// Returns { keyboardOpen, height, offsetTop }. When the Visual Viewport API
// is missing, or no keyboard is open, keyboardOpen is false and callers keep
// their normal dvh layout.
const KEYBOARD_MIN_PX = 120;

export function readViewport(win = typeof window !== "undefined" ? window : undefined) {
    const vv = win?.visualViewport;
    if (!vv) return { keyboardOpen: false, height: 0, offsetTop: 0 };
    const covered = win.innerHeight - vv.height - vv.offsetTop;
    const keyboardOpen = covered > KEYBOARD_MIN_PX || win.innerHeight - vv.height > KEYBOARD_MIN_PX;
    return {
        keyboardOpen,
        height: Math.round(vv.height),
        offsetTop: Math.max(0, Math.round(vv.offsetTop))
    };
}

export default function useKeyboardViewport(enabled = true) {
    const [state, setState] = useState(() => (enabled ? readViewport() : { keyboardOpen: false, height: 0, offsetTop: 0 }));

    useEffect(() => {
        const vv = typeof window !== "undefined" ? window.visualViewport : null;
        if (!enabled || !vv) return undefined;
        let frame = 0;
        const update = () => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                setState((prev) => {
                    const next = readViewport();
                    return prev.keyboardOpen === next.keyboardOpen && prev.height === next.height && prev.offsetTop === next.offsetTop
                        ? prev
                        : next;
                });
            });
        };
        update();
        vv.addEventListener("resize", update);
        vv.addEventListener("scroll", update);
        return () => {
            cancelAnimationFrame(frame);
            vv.removeEventListener("resize", update);
            vv.removeEventListener("scroll", update);
        };
    }, [enabled]);

    return state;
}
