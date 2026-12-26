import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AgeGate, { AGE_OK_KEY, AGE_BLOCKED_KEY } from "../../src/components/AgeGate";

vi.mock("../../src/api/client", () => ({ default: { post: vi.fn() }, extractErrorMessage: () => "error" }));
vi.mock("../../src/context/AuthContext", () => ({ useAuth: () => ({ logout: vi.fn() }) }));
vi.mock("../../src/context/LanguageContext", () => ({ useLanguage: () => ({ t: (k) => k, language: "en", setLanguage: vi.fn() }) }));
vi.mock("../../src/components/LanguageToggle", () => ({ default: () => null }));

const answer = (value) => {
    fireEvent.change(screen.getByLabelText(/^age\.dateOfBirth/), { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "age.confirm" }));
};

describe("AgeGate for visitors", () => {
    beforeEach(() => localStorage.clear());

    it("lets an adult in and remembers it", () => {
        const onVerified = vi.fn();
        render(<MemoryRouter><AgeGate onVisitorVerified={onVerified} /></MemoryRouter>);
        answer("1990-01-01");
        expect(onVerified).toHaveBeenCalled();
        expect(localStorage.getItem(AGE_OK_KEY)).toBe("1");
    });

    it("blocks someone under 18", () => {
        const onVerified = vi.fn();
        render(<MemoryRouter><AgeGate onVisitorVerified={onVerified} /></MemoryRouter>);
        answer(`${new Date().getFullYear() - 10}-01-01`);
        expect(onVerified).not.toHaveBeenCalled();
        expect(localStorage.getItem(AGE_BLOCKED_KEY)).toBe("1");
        expect(screen.getByText("age.blockedTitle")).toBeInTheDocument();
    });
});
