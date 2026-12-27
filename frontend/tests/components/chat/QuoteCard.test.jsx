import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, it, expect, vi } from "vitest";
import QuoteCard from "../../../src/components/chat/QuoteCard";
import { LanguageProvider } from "../../../src/context/LanguageContext";

const quote = {
    id: 1, seller_id: 10, buyer_id: 5, title: "Shop logo", service_title: "Logo design", price: "75000.00",
    delivery_days: 5, status: "pending", expired: false, can_accept: true, booking_id: null
};

const show = (overrides, userId, props = {}) => render(
    <LanguageProvider>
        <MemoryRouter>
            <QuoteCard quote={{ ...quote, ...overrides }} userId={userId} {...props} />
        </MemoryRouter>
    </LanguageProvider>
);

describe("QuoteCard", () => {
    it("lets the buyer accept", () => {
        const onAccept = vi.fn();
        show({}, 5, { onAccept });
        fireEvent.click(screen.getByRole("button", { name: "Accept and pay" }));
        expect(onAccept).toHaveBeenCalled();
    });

    it("gives the seller withdraw, not accept", () => {
        show({}, 10);
        expect(screen.queryByRole("button", { name: "Accept and pay" })).toBeNull();
        expect(screen.getByRole("button", { name: "Withdraw quote" })).toBeTruthy();
    });

    it("links the buyer to payment once accepted", () => {
        show({ status: "accepted", can_accept: false, booking_id: 9, booking_payment_status: "unpaid" }, 5);
        expect(screen.getByRole("link", { name: "Pay now" }).getAttribute("href")).toBe("/bookings/9");
    });
});
