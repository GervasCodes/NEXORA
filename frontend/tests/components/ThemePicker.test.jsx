import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import ThemePicker from "../../src/components/ThemePicker";
import { ThemeProvider } from "../../src/context/ThemeContext";
import { LanguageProvider } from "../../src/context/LanguageContext";

const renderPicker = (props = {}) =>
    render(
        <LanguageProvider>
            <ThemeProvider><ThemePicker {...props} /></ThemeProvider>
        </LanguageProvider>
    );

describe("ThemePicker", () => {
    beforeEach(() => {
        localStorage.clear();
        document.documentElement.removeAttribute("data-palette");
    });

    it("shows every palette as a radio and marks default as selected", () => {
        renderPicker();
        const radios = screen.getAllByRole("radio");
        expect(radios).toHaveLength(3 + 6);
        expect(screen.getByRole("radio", { name: /default/i })).toHaveAttribute("aria-checked", "true");
    });

    it("previews instantly and remembers the choice", () => {
        renderPicker();
        fireEvent.click(screen.getByRole("radio", { name: /ocean/i }));
        expect(document.documentElement.getAttribute("data-palette")).toBe("ocean");
        expect(screen.getByRole("radio", { name: /ocean/i })).toHaveAttribute("aria-checked", "true");
        expect(localStorage.getItem("nexora_palette")).toBe("ocean");
    });

    it("reports mode changes so Account can save them to the profile", () => {
        const onModeChange = vi.fn();
        renderPicker({ onModeChange });
        fireEvent.click(screen.getByRole("radio", { name: /dark/i }));
        expect(onModeChange).toHaveBeenCalledWith("dark");
        expect(localStorage.getItem("nexora_theme")).toBe("dark");
    });
});
