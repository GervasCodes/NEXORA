import { describe, it, expect } from "vitest";
import { HIDE_FOOTER_ROUTES, isThreadRoute, shouldHideFooter } from "../../src/utils/footerRoutes";

describe("shouldHideFooter", () => {
    it("hides the footer on chat, the assistant and the feed", () => {
        for (const p of ["/messages", "/messages/42", "/messages/42/", "/assistant", "/feed"]) {
            expect(shouldHideFooter(p), p).toBe(true);
        }
    });

    it("hides it on dashboards that carry their own shell", () => {
        for (const p of ["/seller", "/seller/products", "/seller/stock/items", "/delivery", "/delivery/earnings", "/business/anything", "/admin", "/admin/users"]) {
            expect(shouldHideFooter(p), p).toBe(true);
        }
    });

    it("hides it on focused flows: checkout, auth, order tracking, live selling", () => {
        for (const p of ["/checkout", "/login", "/register", "/orders/17/tracking", "/live-selling", "/live-selling/room-3"]) {
            expect(shouldHideFooter(p), p).toBe(true);
        }
    });

    it("keeps the footer on content pages", () => {
        for (const p of ["/", "/products", "/products/some-slug", "/about", "/terms", "/contact", "/how-it-works", "/orders", "/orders/17", "/account", "/business-tools", "/messages-help", "/sellers"]) {
            expect(shouldHideFooter(p), p).toBe(false);
        }
    });

    it("is safe with empty input", () => {
        expect(shouldHideFooter("")).toBe(false);
        expect(shouldHideFooter(undefined)).toBe(false);
    });

    it("has no duplicate patterns", () => {
        expect(new Set(HIDE_FOOTER_ROUTES).size).toBe(HIDE_FOOTER_ROUTES.length);
    });
});

describe("isThreadRoute", () => {
    it("matches only an open conversation", () => {
        expect(isThreadRoute("/messages/9")).toBe(true);
        expect(isThreadRoute("/messages")).toBe(false);
        expect(isThreadRoute("/messages/9/extra")).toBe(false);
        expect(isThreadRoute("/assistant")).toBe(false);
    });
});
