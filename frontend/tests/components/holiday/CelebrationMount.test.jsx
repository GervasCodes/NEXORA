import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { LanguageProvider } from "../../../src/context/LanguageContext";

let mockHoliday = {};
vi.mock("../../../src/context/HolidayContext", () => ({
    useHoliday: () => mockHoliday,
    seasonYear: () => 2027
}));

import CelebrationMount from "../../../src/components/CelebrationMount";

const MIDNIGHT = Date.parse("2026-12-31T21:00:00Z"); // 00:00 1 Jan 2027 in Dar es Salaam
const KEY = "nexora_newyear_celebration:2027";
const BANNER_KEY = "nexora_newyear_banner:2027";

const make = (over = {}) => ({
    phase: "countdown", year: 2027, startsAtMs: MIDNIGHT, offsetMs: 0, durationMs: 60000, ...over
});
const base = (over = {}) => ({
    celebration: make(), suppressed: false, suppressedBy: null, dismissed: false, previewNonce: 0, ...over
});

let visibility = "visible";
let cafSpy;

function GoTo({ to }) {
    const navigate = useNavigate();
    return <button onClick={() => navigate(to)}>go</button>;
}

const ui = (path = "/") => (
    <MemoryRouter initialEntries={[path]}>
        <LanguageProvider>
            <GoTo to="/" />
            <CelebrationMount />
        </LanguageProvider>
    </MemoryRouter>
);

// Lets the lazy chunk resolve and timers/effects run.
const advance = async (ms = 0) => {
    await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
    });
    await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
    });
};

beforeEach(async () => {
    // Warm the lazy chunk so fake timers do not have to wait on module loading.
    await import("../../../src/components/holiday/CelebrationUI");
    localStorage.clear();
    visibility = "visible";
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
        new Proxy({}, { get: () => vi.fn(), set: () => true })
    );
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 7);
    cafSpy = vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    vi.setSystemTime(MIDNIGHT - 10000);
    mockHoliday = base();
});

afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
    delete document.visibilityState;
});

describe("CelebrationMount", () => {
    it("(a) renders nothing when there is no celebration", async () => {
        mockHoliday = base({ celebration: null });
        render(ui());
        await advance(1000);
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(screen.queryByRole("timer")).toBeNull();
        expect(screen.queryByRole("status")).toBeNull();
    });

    it("(b) shows the countdown banner before midnight and ticks down", async () => {
        render(ui());
        await advance();
        expect(screen.getByRole("timer")).toHaveTextContent("New Year 2027 in 00:00:10");
        await advance(3000);
        expect(screen.getByRole("timer")).toHaveTextContent("New Year 2027 in 00:00:07");
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("(b) the countdown banner can be closed", async () => {
        render(ui());
        await advance();
        fireEvent.click(screen.getByRole("button", { name: "Close this message" }));
        expect(screen.queryByRole("timer")).toBeNull();
    });

    it("(b) uses the server offset to correct a wrong device clock", async () => {
        mockHoliday = base({ celebration: make({ offsetMs: 5000 }) });
        render(ui());
        await advance();
        expect(screen.getByRole("timer")).toHaveTextContent("00:00:05");
    });

    it("(c) starts the overlay at midnight and records the year as played", async () => {
        render(ui());
        await advance();
        expect(screen.getByRole("timer")).toBeInTheDocument();
        expect(localStorage.getItem(KEY)).toBeNull();
        await advance(10000);
        expect(screen.getByRole("dialog")).toBeInTheDocument();
        expect(screen.queryByRole("timer")).toBeNull();
        expect(localStorage.getItem(KEY)).toBe("1");
    });

    it("(d) a January visit plays once on first open", async () => {
        vi.setSystemTime(MIDNIGHT + 3 * 86400000);
        mockHoliday = base({ celebration: make({ phase: "celebration" }) });
        render(ui());
        await advance();
        expect(screen.getByRole("dialog")).toBeInTheDocument();
        expect(localStorage.getItem(KEY)).toBe("1");
    });

    it("(d) does not play when this device already played this year", async () => {
        vi.setSystemTime(MIDNIGHT + 3 * 86400000);
        localStorage.setItem(KEY, "1");
        mockHoliday = base({ celebration: make({ phase: "celebration" }) });
        render(ui());
        await advance(1000);
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(screen.queryByRole("status")).toBeNull();
    });

    it("(d) another year's key does not block this year", async () => {
        vi.setSystemTime(MIDNIGHT + 86400000);
        localStorage.setItem("nexora_newyear_celebration:2026", "1");
        mockHoliday = base({ celebration: make({ phase: "celebration" }) });
        render(ui());
        await advance();
        expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    it.each(["dataSaver", "reducedMotion"])("(e) suppressed by %s shows the static greeting, never the overlay", async (by) => {
        vi.setSystemTime(MIDNIGHT + 86400000);
        mockHoliday = base({ celebration: make({ phase: "celebration" }), suppressed: true, suppressedBy: by });
        render(ui());
        await advance(1000);
        expect(screen.queryByRole("dialog")).toBeNull();
        const banner = screen.getByRole("status");
        expect(banner).toHaveTextContent("Happy New Year 2027 from all of us at NEXORA!");
        expect(localStorage.getItem(KEY)).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Close this message" }));
        expect(screen.queryByRole("status")).toBeNull();
        expect(localStorage.getItem(BANNER_KEY)).toBe("1");
    });

    it("(e) a greeting closed earlier stays closed", async () => {
        vi.setSystemTime(MIDNIGHT + 86400000);
        localStorage.setItem(BANNER_KEY, "1");
        mockHoliday = base({ celebration: make({ phase: "celebration" }), suppressed: true, suppressedBy: "dataSaver" });
        render(ui());
        await advance(1000);
        expect(screen.queryByRole("status")).toBeNull();
    });

    it("(f) dismissed shows nothing, before or after midnight", async () => {
        mockHoliday = base({ dismissed: true });
        render(ui());
        await advance(1000);
        expect(screen.queryByRole("timer")).toBeNull();
        await advance(10000);
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(localStorage.getItem(KEY)).toBeNull();
    });

    it("(g) does not start while the tab is hidden, starts when it becomes visible", async () => {
        vi.setSystemTime(MIDNIGHT + 1000);
        visibility = "hidden";
        mockHoliday = base({ celebration: make({ phase: "celebration" }) });
        render(ui());
        await advance(1000);
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(localStorage.getItem(KEY)).toBeNull();

        visibility = "visible";
        await act(async () => {
            document.dispatchEvent(new Event("visibilitychange"));
        });
        await advance();
        expect(screen.getByRole("dialog")).toBeInTheDocument();
        expect(localStorage.getItem(KEY)).toBe("1");
    });

    it("(h) waits on /checkout without losing the show", async () => {
        vi.setSystemTime(MIDNIGHT + 1000);
        mockHoliday = base({ celebration: make({ phase: "celebration" }) });
        render(ui("/checkout"));
        await advance(2000);
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(localStorage.getItem(KEY)).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "go" }));
        await advance();
        expect(screen.getByRole("dialog")).toBeInTheDocument();
        expect(localStorage.getItem(KEY)).toBe("1");
    });

    it("(i) admin preview plays with no celebration and does not record it", async () => {
        mockHoliday = base({ celebration: null });
        const { rerender } = render(ui());
        await advance();
        expect(screen.queryByRole("dialog")).toBeNull();

        mockHoliday = base({ celebration: null, previewNonce: 1 });
        rerender(ui());
        await advance();
        expect(screen.getByRole("dialog")).toBeInTheDocument();
        expect(screen.getByRole("heading")).toHaveTextContent("Happy New Year 2027");
        expect(localStorage.getItem(KEY)).toBeNull();
    });

    it("(i) admin preview under reduced motion shows the static greeting instead", async () => {
        mockHoliday = base({ celebration: null, suppressed: true, suppressedBy: "reducedMotion" });
        const { rerender } = render(ui());
        await advance();
        mockHoliday = base({ celebration: null, suppressed: true, suppressedBy: "reducedMotion", previewNonce: 1 });
        rerender(ui());
        await advance();
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(screen.getByRole("status")).toHaveTextContent("Happy New Year 2027");
        expect(localStorage.getItem(KEY)).toBeNull();
    });

    it("(i) a preview is not repeated by a re-render with the same nonce", async () => {
        mockHoliday = base({ celebration: null, previewNonce: 1 });
        const { rerender } = render(ui());
        await advance();
        fireEvent.click(screen.getByRole("button", { name: "Skip the New Year celebration" }));
        expect(screen.queryByRole("dialog")).toBeNull();
        rerender(ui());
        await advance();
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("(j) the overlay closes itself after durationMs", async () => {
        vi.setSystemTime(MIDNIGHT + 1000);
        mockHoliday = base({ celebration: make({ phase: "celebration", durationMs: 3000 }) });
        render(ui());
        await advance();
        expect(screen.getByRole("dialog")).toBeInTheDocument();
        await advance(2000);
        expect(screen.getByRole("dialog")).toBeInTheDocument();
        await advance(1500);
        expect(screen.queryByRole("dialog")).toBeNull();
        // Closed for good: it was recorded, so it does not restart.
        await advance(2000);
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("(j) cancels the animation frame on unmount", async () => {
        vi.setSystemTime(MIDNIGHT + 1000);
        mockHoliday = base({ celebration: make({ phase: "celebration" }) });
        const { unmount } = render(ui());
        await advance();
        expect(window.requestAnimationFrame).toHaveBeenCalled();
        cafSpy.mockClear();
        unmount();
        expect(cafSpy).toHaveBeenCalledWith(7);
    });

    it("turning reduced motion on mid-show ends the overlay", async () => {
        vi.setSystemTime(MIDNIGHT + 1000);
        mockHoliday = base({ celebration: make({ phase: "celebration" }) });
        const { rerender } = render(ui());
        await advance();
        expect(screen.getByRole("dialog")).toBeInTheDocument();
        mockHoliday = base({ celebration: make({ phase: "celebration" }), suppressed: true, suppressedBy: "reducedMotion" });
        rerender(ui());
        await advance();
        expect(screen.queryByRole("dialog")).toBeNull();
    });
});
