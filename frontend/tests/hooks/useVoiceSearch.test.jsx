import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import useVoiceSearch, { voiceErrorKey, speechLanguages } from "../../src/hooks/useVoiceSearch";

let instances;
class FakeRecognition {
    constructor() { this.started = false; this.aborted = false; this.stopped = false; instances.push(this); }
    start() { this.started = true; this.onstart?.(); }
    stop() { this.stopped = true; this.onend?.(); }
    abort() { this.aborted = true; }
}
const result = (text, isFinal) => ({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal })] });

beforeEach(() => {
    instances = [];
    vi.useFakeTimers();
    window.SpeechRecognition = FakeRecognition;
    Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
});
afterEach(() => { vi.useRealTimers(); delete window.SpeechRecognition; delete window.webkitSpeechRecognition; });

describe("useVoiceSearch", () => {
    it("picks the language from the app language", () => {
        expect(speechLanguages("sw")[0]).toBe("sw-TZ");
        expect(speechLanguages("en")[0]).toBe("en-TZ");
        const { result: r } = renderHook(() => useVoiceSearch({ language: "sw" }));
        act(() => r.current.start());
        expect(instances[0].lang).toBe("sw-TZ");
        expect(instances[0].interimResults).toBe(true);
        expect(r.current.state).toBe("listening");
    });

    it("falls back to the next language code when the browser rejects one", () => {
        const { result: r } = renderHook(() => useVoiceSearch({ language: "en" }));
        act(() => r.current.start());
        act(() => instances[0].onerror({ error: "language-not-supported" }));
        expect(instances[1].lang).toBe("en-US");
        expect(r.current.state).toBe("listening");
    });

    it("shows interim text, then delivers the final text and returns to idle", () => {
        const onInterim = vi.fn(); const onResult = vi.fn();
        const { result: r } = renderHook(() => useVoiceSearch({ onInterim, onResult }));
        act(() => r.current.start());
        act(() => instances[0].onresult(result("red sho", false)));
        expect(onInterim).toHaveBeenCalledWith("red sho");
        act(() => instances[0].onresult(result("red shoes", true)));
        expect(onResult).toHaveBeenCalledWith("red shoes");
        expect(r.current.state).toBe("idle");
    });

    it("stops by itself after a short silence", () => {
        const { result: r } = renderHook(() => useVoiceSearch({}));
        act(() => r.current.start());
        act(() => instances[0].onresult(result("hello", false)));
        expect(instances[0].stopped).toBe(false);
        act(() => { vi.advanceTimersByTime(2100); });
        expect(instances[0].stopped).toBe(true);
    });

    it("tap-to-stop works", () => {
        const { result: r } = renderHook(() => useVoiceSearch({}));
        act(() => r.current.toggle());
        expect(r.current.state).toBe("listening");
        act(() => r.current.toggle());
        expect(instances[0].stopped).toBe(true);
        expect(r.current.state).toBe("idle");
    });

    it.each(["not-allowed", "service-not-allowed", "no-speech", "audio-capture", "network"])("maps the %s error to a message", (code) => {
        const { result: r } = renderHook(() => useVoiceSearch({}));
        act(() => r.current.start());
        act(() => instances[0].onerror({ error: code }));
        expect(r.current.state).toBe("error");
        expect(r.current.errorCode).toBe(code);
        expect(voiceErrorKey(code)).toBe(`voice.err.${code}`);
    });

    it("unknown errors use the generic message; our own abort is ignored", () => {
        expect(voiceErrorKey("weird")).toBe("voice.err.unknown");
        const { result: r } = renderHook(() => useVoiceSearch({}));
        act(() => r.current.start());
        act(() => instances[0].onerror({ error: "aborted" }));
        expect(r.current.state).toBe("listening");
    });

    it("is unsupported without SpeechRecognition (e.g. Firefox) or without HTTPS", () => {
        delete window.SpeechRecognition;
        const a = renderHook(() => useVoiceSearch({}));
        expect(a.result.current.state).toBe("unsupported");
        expect(a.result.current.supported).toBe(false);
        window.SpeechRecognition = FakeRecognition;
        Object.defineProperty(window, "isSecureContext", { value: false, configurable: true });
        expect(renderHook(() => useVoiceSearch({})).result.current.state).toBe("unsupported");
    });

    it("aborts the recognizer on unmount", () => {
        const { result: r, unmount } = renderHook(() => useVoiceSearch({}));
        act(() => r.current.start());
        unmount();
        expect(instances[0].aborted).toBe(true);
    });
});
