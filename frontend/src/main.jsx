// Must stay the first import: guards localStorage/sessionStorage before any other module touches them.
import "./utils/installSafeStorage.js";
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import * as Sentry from "@sentry/react";
import { HelmetProvider } from "react-helmet-async";
import App from "./App.jsx";
import ErrorFallback from "./components/ErrorFallback.jsx";
import { AuthProvider } from "./context/AuthContext.jsx";
import { CartProvider } from "./context/CartContext.jsx";
import { SocketProvider } from "./context/SocketContext.jsx";
import { ThemeProvider } from "./context/ThemeContext.jsx";
import { CurrencyProvider } from "./context/CurrencyContext.jsx";
import { DataSaverProvider } from "./context/DataSaverContext.jsx";
import { HolidayProvider } from "./context/HolidayContext.jsx";
import { LanguageProvider } from "./context/LanguageContext.jsx";
import { WishlistProvider } from "./context/WishlistContext.jsx";
import { ToastProvider } from "./context/ToastContext.jsx";
import { AIAssistantProvider } from "./context/AIAssistantContext.jsx";
import { initWebVitals } from "./utils/seoMetrics.js";
// Self-hosted fonts (Phase 1): Latin subsets only, served from our own
// origin instead of a render-blocking Google Fonts stylesheet.
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "@fontsource-variable/fraunces/wght.css";
import "@fontsource-variable/fraunces/wght-italic.css";
import "./index.css";
import "./palettes.css";

// Same "degrade gracefully when unconfigured" pattern as the backend
// (see backend/src/config/sentry.js) - VITE_SENTRY_DSN is optional, so
// local dev never needs a real DSN. tracesSampleRate/replay are left off
// by default (error tracking only) for the same free-tier-quota reason
// documented on the backend side.
if (import.meta.env.VITE_SENTRY_DSN) {
    Sentry.init({
        dsn: import.meta.env.VITE_SENTRY_DSN,
        environment: import.meta.env.VITE_SENTRY_ENVIRONMENT || import.meta.env.MODE
    });
}

// Field Core Web Vitals (sampled) - see utils/seoMetrics.js.
initWebVitals();

if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
        navigator.serviceWorker.register("/sw.js").catch(() => {

        });
    });

    // (Resilience & Growth): sw.js calls self.skipWaiting() on
    // every install, so a newly-deployed service worker takes over an
    // already-open tab's requests almost immediately - but that tab's
    // already-loaded JS/HTML in memory is still the old build. Rather
    // than force a reload mid-session (losing an unsaved cart edit, a
    // half-typed message, etc.), dispatch an event the UI can react to
    // with a dismissible "update available" prompt - see
    // UpdateAvailableBanner.jsx. `hadController` distinguishes a genuine
    // update (a service worker was already controlling this tab, and a
    // new one just took over) from a first-ever visit (no controller yet,
    // nothing to "update" from) - without it, every brand-new visitor
    // would see an "update available" prompt on their very first load.
    // `refreshed` guards against this firing more than once per page load.
    let refreshed = false;
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (refreshed) return;
        refreshed = true;
        if (hadController) {
            window.dispatchEvent(new Event("nexora:sw-updated"));
        }
    });
}

// Tells public/boot-guard.js that the app has started (so it does not show its "taking longer than
// usual" message), removes that message if it already appeared, and forwards anything the guard
// recorded before start-up (script load failures, early errors) to Sentry.
function BootReady() {
    useEffect(() => {
        document.documentElement.setAttribute("data-app-mounted", "1");
        window.__nexoraBootGuard?.clear?.();
        const early = window.__nexoraBootErrors;
        if (import.meta.env.VITE_SENTRY_DSN && Array.isArray(early) && early.length) {
            Sentry.captureMessage("Errors recorded before the app started", { level: "warning", extra: { early } });
        }
    }, []);
    return null;
}

createRoot(document.getElementById("root")).render(
    <StrictMode>
        <BootReady />
        <HelmetProvider>
            <ThemeProvider>
                <LanguageProvider>
                    <CurrencyProvider>
                        <DataSaverProvider>
                        <BrowserRouter>
                            <AuthProvider>
                                <HolidayProvider>
                                <SocketProvider>
                                    <CartProvider>
                                        <WishlistProvider>
                                            <ToastProvider>
                                                <AIAssistantProvider>
                                                    <Sentry.ErrorBoundary fallback={<ErrorFallback />}>
                                                        <App />
                                                    </Sentry.ErrorBoundary>
                                                </AIAssistantProvider>
                                            </ToastProvider>
                                        </WishlistProvider>
                                    </CartProvider>
                                </SocketProvider>
                                </HolidayProvider>
                            </AuthProvider>
                        </BrowserRouter>
                        </DataSaverProvider>
                    </CurrencyProvider>
                </LanguageProvider>
            </ThemeProvider>
        </HelmetProvider>
    </StrictMode>
);
