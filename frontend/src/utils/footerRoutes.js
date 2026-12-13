import { matchPath } from "react-router-dom";

// One place that decides where the storefront footer is NOT shown.
// Footer stays on content pages (home, products, about, terms, ...) and is
// hidden on focused, task-style screens that have their own chrome.
//
// Patterns use react-router syntax. "/seller/*" also matches "/seller".
export const HIDE_FOOTER_ROUTES = [
    // Own shell / dashboards
    "/admin/*",
    "/seller/*",
    "/business/*",
    "/delivery/*",
    // Messaging and the assistant
    "/messages",
    "/messages/:id",
    "/assistant",
    // Focused flows
    "/checkout",
    "/login",
    "/register",
    "/orders/:id/tracking",
    "/live-selling",
    "/live-selling/*",
    "/feed"
];

// The open conversation is full screen: no header, footer or floating buttons.
export const THREAD_ROUTE = "/messages/:id";

const matches = (pattern, pathname) => !!matchPath({ path: pattern, end: true }, pathname);

export function shouldHideFooter(pathname) {
    if (!pathname) return false;
    return HIDE_FOOTER_ROUTES.some((pattern) => matches(pattern, pathname));
}

export function isThreadRoute(pathname) {
    return !!pathname && matches(THREAD_ROUTE, pathname);
}
