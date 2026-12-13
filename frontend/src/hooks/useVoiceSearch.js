// Reusable speech-to-text hook (voice search, AI assistant input).
// States: "idle" | "listening" | "error" | "unsupported".
// Uses the app language (Kiswahili -> sw-TZ, English -> en-TZ then en-US) and
// falls back to the next language code if the browser rejects one.
import { useCallback, useEffect, useRef, useState } from "react";

const SILENCE_MS = 2000; // stop this long after the last words
const LANGS = { sw: ["sw-TZ", "sw-KE"], en: ["en-TZ", "en-US"] };

export const speechLanguages = (language) => LANGS[language === "sw" ? "sw" : "en"];

export const getSpeechRecognition = () => {
    if (typeof window === "undefined") return null;
    if (window.isSecureContext === false) return null; // HTTPS (or localhost) only
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
};

// Error codes -> i18n keys (voice.err.<code>)
export const VOICE_ERRORS = ["not-allowed", "service-not-allowed", "no-speech", "audio-capture", "network", "language-not-supported"];
export const voiceErrorKey = (code) => `voice.err.${VOICE_ERRORS.includes(code) ? code : "unknown"}`;

export default function useVoiceSearch({ language = "en", onResult, onInterim } = {}) {
    const Api = getSpeechRecognition();
    const [state, setState] = useState(Api ? "idle" : "unsupported");
    const [errorCode, setErrorCode] = useState(null);
    const recRef = useRef(null);
    const silenceRef = useRef(null);
    const cbRef = useRef({ onResult, onInterim });
    cbRef.current = { onResult, onInterim };

    const clearSilence = () => { clearTimeout(silenceRef.current); silenceRef.current = null; };

    const teardown = useCallback(() => {
        clearSilence();
        const rec = recRef.current;
        recRef.current = null;
        if (rec) {
            rec.onresult = rec.onerror = rec.onend = rec.onstart = null;
            try { rec.abort(); } catch { /* already stopped */ }
        }
    }, []);

    const begin = useCallback((langIndex) => {
        const Ctor = getSpeechRecognition();
        if (!Ctor) { setState("unsupported"); return; }
        const langs = speechLanguages(language);
        const rec = new Ctor();
        recRef.current = rec;
        rec.lang = langs[langIndex];
        rec.interimResults = true;
        rec.continuous = false;
        rec.maxAlternatives = 1;
        let heard = false;

        rec.onstart = () => { setErrorCode(null); setState("listening"); };
        rec.onresult = (event) => {
            let interim = "";
            let final = "";
            for (let i = event.resultIndex ?? 0; i < event.results.length; i += 1) {
                const r = event.results[i];
                if (r.isFinal) final += r[0].transcript; else interim += r[0].transcript;
            }
            heard = true;
            clearSilence();
            if (final.trim()) {
                cbRef.current.onResult?.(final.trim());
                teardown();
                setState("idle");
                return;
            }
            if (interim) cbRef.current.onInterim?.(interim.trim());
            silenceRef.current = setTimeout(() => { try { rec.stop(); } catch { /* ignore */ } }, SILENCE_MS);
        };
        rec.onerror = (event) => {
            const code = event?.error;
            if (code === "aborted") return; // we stopped it ourselves
            if (code === "language-not-supported" && langIndex + 1 < langs.length) {
                teardown();
                begin(langIndex + 1);
                return;
            }
            teardown();
            setErrorCode(code || "unknown");
            setState("error");
        };
        rec.onend = () => {
            // Ended without a final result: if words were heard keep them in the box (interim), otherwise just go idle.
            clearSilence();
            if (recRef.current === rec) { recRef.current = null; setState((s) => (s === "error" ? s : "idle")); }
            void heard;
        };
        try { rec.start(); } catch { teardown(); setErrorCode("unknown"); setState("error"); }
    }, [language, teardown]);

    const start = useCallback(() => {
        if (!getSpeechRecognition()) { setState("unsupported"); return; }
        if (recRef.current) return;
        begin(0);
    }, [begin]);

    const stop = useCallback(() => {
        const rec = recRef.current;
        if (!rec) return;
        clearSilence();
        try { rec.stop(); } catch { teardown(); setState("idle"); }
    }, [teardown]);

    const toggle = useCallback(() => (recRef.current ? stop() : start()), [start, stop]);

    useEffect(() => teardown, [teardown]); // cleanup on unmount

    return { state, errorCode, supported: state !== "unsupported", listening: state === "listening", start, stop, toggle };
}
