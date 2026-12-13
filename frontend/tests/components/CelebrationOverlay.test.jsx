import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act, fireEvent, waitFor } from "@testing-library/react";
import { LanguageProvider } from "../../../src/context/LanguageContext";
import { CelebrationOverlay, CelebrationBanner } from "../../../src/components/holiday/CelebrationUI";
import en from "../../../src/i18n/en";
import sw from "../../../src/i18n/sw";

const KEYS = [
    "holiday.greeting.newyear", "holiday.celebration.skip", "holiday.celebration.skipLabel",
    "holiday.celebration.from", "holiday.celebration.msg1", "holiday.celebration.msg2",
    "holiday.celebration.msg3", "holiday.celebration.countdown", "holiday.celebration.banner",
    "holiday.celebration.bannerClose", "common.startShopping"
];

const wrap = (node) => <LanguageProvider>{node}</LanguageProvider>;

beforeEach(() => {
    localStorage.clear();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
        new Proxy({}, { get: () => vi.fn(), set: () => true })
    );
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 7);
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
});

afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    window.history.replaceState(null, "", "/");
    document.body.style.overflow = "";
});

describe("CelebrationOverlay", () => {
    it("greets in English with a real, focused Skip button", () => {
        render(wrap(<CelebrationOverlay year={2027} onClose={() => {}} />));
        expect(screen.getByRole("dialog")).toHaveAttribute("aria-modal", "true");
        expect(screen.getByRole("heading", { name: "Happy New Year 2027" })).toBeInTheDocument();
        const skip = screen.getByRole("button", { name: "Skip the New Year celebration" });
        expect(skip.tagName).toBe("BUTTON");
        expect(skip).toHaveAttribute("type", "button");
        expect(skip).toHaveFocus();
    });

    it("greets in Kiswahili when that language is selected", async () => {
        window.history.replaceState(null, "", "/?lang=sw");
        render(wrap(<CelebrationOverlay year={2027} onClose={() => {}} />));
        await waitFor(() => expect(screen.getByRole("heading")).toHaveTextContent("Heri ya Mwaka Mpya 2027"));
        expect(screen.getByRole("button", { name: "Anza kununua" })).toBeInTheDocument();
    });

    it("has Kiswahili strings for every key, different from English", () => {
        for (const key of KEYS) {
            expect(en[key], `en ${key}`).toBeTruthy();
            expect(sw[key], `sw ${key}`).toBeTruthy();
            expect(sw[key], `sw differs ${key}`).not.toBe(en[key]);
        }
    });

    it("Escape calls onClose", () => {
        const onClose = vi.fn();
        render(wrap(<CelebrationOverlay year={2027} onClose={onClose} />));
        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("Skip and Start shopping both call onClose", () => {
        const onClose = vi.fn();
        render(wrap(<CelebrationOverlay year={2027} onClose={onClose} />));
        fireEvent.click(screen.getByRole("button", { name: "Skip the New Year celebration" }));
        fireEvent.click(screen.getByRole("button", { name: "Start shopping" }));
        expect(onClose).toHaveBeenCalledTimes(2);
    });

    it("traps Tab focus between the two buttons", () => {
        render(wrap(<CelebrationOverlay year={2027} onClose={() => {}} />));
        const dialog = screen.getByRole("dialog");
        const skip = screen.getByRole("button", { name: "Skip the New Year celebration" });
        const start = screen.getByRole("button", { name: "Start shopping" });
        expect(skip).toHaveFocus();

        start.focus();
        fireEvent.keyDown(dialog, { key: "Tab" });
        expect(skip).toHaveFocus();

        fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
        expect(start).toHaveFocus();
    });

    it("locks page scroll and restores overflow on unmount", () => {
        document.body.style.overflow = "auto";
        const { unmount } = render(wrap(<CelebrationOverlay year={2027} onClose={() => {}} />));
        expect(document.body.style.overflow).toBe("hidden");
        unmount();
        expect(document.body.style.overflow).toBe("auto");
    });

    it("returns focus to the previously focused element", () => {
        const opener = document.createElement("button");
        document.body.appendChild(opener);
        opener.focus();
        const { unmount } = render(wrap(<CelebrationOverlay year={2027} onClose={() => {}} />));
        expect(opener).not.toHaveFocus();
        unmount();
        expect(opener).toHaveFocus();
        opener.remove();
    });

    it("rotates the message every 12 seconds", () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
        render(wrap(<CelebrationOverlay year={2027} durationMs={60000} onClose={() => {}} />));
        const live = () => document.querySelector("[aria-live='polite']");
        expect(live()).toHaveTextContent("Thank you for shopping, selling and delivering with NEXORA in 2026.");
        act(() => { vi.advanceTimersByTime(12500); });
        expect(live()).toHaveTextContent("Every order and every smile");
        act(() => { vi.advanceTimersByTime(12000); });
        expect(live()).toHaveTextContent("Here is to a 2027 full of great finds");
    });

    it("calls onClose when durationMs has elapsed", () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
        const onClose = vi.fn();
        render(wrap(<CelebrationOverlay year={2027} durationMs={2000} onClose={onClose} />));
        act(() => { vi.advanceTimersByTime(1000); });
        expect(onClose).not.toHaveBeenCalled();
        act(() => { vi.advanceTimersByTime(1500); });
        expect(onClose).toHaveBeenCalled();
    });

    it("never uses sound: no audio/video element and no Audio constructor call", () => {
        const AudioSpy = vi.fn();
        const original = window.Audio;
        window.Audio = AudioSpy;
        try {
            const { container } = render(wrap(<CelebrationOverlay year={2027} onClose={() => {}} />));
            expect(container.querySelector("audio, video")).toBeNull();
            expect(document.querySelector("audio, video")).toBeNull();
            expect(AudioSpy).not.toHaveBeenCalled();
        } finally {
            window.Audio = original;
        }
    });
});

describe("CelebrationBanner", () => {
    it("countdown is a timer with the formatted time", () => {
        render(wrap(<CelebrationBanner kind="countdown" year={2027} remainingMs={3661000} onClose={() => {}} />));
        expect(screen.getByRole("timer")).toHaveTextContent("New Year 2027 in 01:01:01");
    });

    it("greeting is a static status with a close button", () => {
        const onClose = vi.fn();
        render(wrap(<CelebrationBanner kind="greeting" year={2027} onClose={onClose} />));
        expect(screen.getByRole("status")).toHaveTextContent("Happy New Year 2027 from all of us at NEXORA!");
        fireEvent.click(screen.getByRole("button", { name: "Close this message" }));
        expect(onClose).toHaveBeenCalled();
    });
});
