import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { ThemeProvider, useTheme } from "../../src/context/ThemeContext";

let api;
function Probe() {
    api = useTheme();
    return <span data-testid="state">{api.theme}|{api.palette}</span>;
}

const mount = () => render(<ThemeProvider><Probe /></ThemeProvider>);
const root = document.documentElement;

describe("ThemeContext palettes", () => {
    beforeEach(() => {
        localStorage.clear();
        root.removeAttribute("data-palette");
        root.classList.remove("dark");
    });

    it("defaults to today's look: system mode, default palette, no attribute", () => {
        mount();
        expect(screen.getByTestId("state").textContent).toBe("system|default");
        expect(root.hasAttribute("data-palette")).toBe(false);
    });

    it("applies and persists a palette, and keeps light/dark independent", () => {
        mount();
        act(() => api.setPalette("ocean"));
        expect(root.getAttribute("data-palette")).toBe("ocean");
        expect(localStorage.getItem("nexora_palette")).toBe("ocean");
        act(() => api.setTheme("dark"));
        expect(root.classList.contains("dark")).toBe(true);
        expect(root.getAttribute("data-palette")).toBe("ocean");
        expect(root.getAttribute("data-theme-mode")).toBe("dark");
    });

    it("restores the stored palette on a fresh mount", () => {
        localStorage.setItem("nexora_palette", "sunset");
        mount();
        expect(screen.getByTestId("state").textContent).toBe("system|sunset");
        expect(root.getAttribute("data-palette")).toBe("sunset");
    });

    it("ignores invalid stored and requested values", () => {
        localStorage.setItem("nexora_palette", "neon");
        mount();
        expect(screen.getByTestId("state").textContent).toBe("system|default");
        act(() => api.setPalette("neon"));
        expect(api.palette).toBe("default");
        expect(localStorage.getItem("nexora_palette")).toBe("neon"); // untouched, not rewritten
    });

    it("choosing default clears storage and the attribute", () => {
        localStorage.setItem("nexora_palette", "forest");
        mount();
        act(() => api.setPalette("default"));
        expect(localStorage.getItem("nexora_palette")).toBeNull();
        expect(root.hasAttribute("data-palette")).toBe(false);
    });
});
