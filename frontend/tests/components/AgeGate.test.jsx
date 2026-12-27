import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AgeGate from "../../src/components/AgeGate";
import api from "../../src/api/client";

vi.mock("../../src/api/client", () => ({ default: { post: vi.fn() }, extractErrorMessage: () => "error" }));
vi.mock("../../src/context/AuthContext", () => ({ useAuth: () => ({ logout: vi.fn() }) }));
vi.mock("../../src/context/LanguageContext", () => ({ useLanguage: () => ({ t: (k) => k, language: "en", setLanguage: vi.fn() }) }));
vi.mock("../../src/components/LanguageToggle", () => ({ default: () => null }));

const answer = (value) => {
    fireEvent.change(screen.getByLabelText(/^age\.dateOfBirth/), { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "age.confirm" }));
};

describe("AgeGate after login", () => {
    beforeEach(() => vi.clearAllMocks());

    it("sends the date of birth to the server", () => {
        api.post.mockReturnValue(new Promise(() => {}));
        render(<MemoryRouter><AgeGate /></MemoryRouter>);
        answer("1990-01-01");
        expect(api.post).toHaveBeenCalledWith("/auth/age-verification", { date_of_birth: "1990-01-01" });
    });

    it("shows the blocked screen when the server restricts the account", async () => {
        api.post.mockRejectedValue({ response: { data: { code: "AGE_RESTRICTED" } } });
        render(<MemoryRouter><AgeGate /></MemoryRouter>);
        answer(`${new Date().getFullYear() - 10}-01-01`);
        await waitFor(() => expect(screen.getByText("age.blockedTitle")).toBeInTheDocument());
    });

    it("starts blocked for an already restricted account", () => {
        render(<MemoryRouter><AgeGate restricted /></MemoryRouter>);
        expect(screen.getByText("age.blockedTitle")).toBeInTheDocument();
    });
});
