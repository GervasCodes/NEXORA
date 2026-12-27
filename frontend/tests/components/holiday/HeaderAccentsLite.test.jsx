import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { LanguageProvider } from "../../../src/context/LanguageContext";
import { HeaderLights, LogoAccent } from "../../../src/components/holiday/HeaderAccents";

const wrap = (ui) => render(<LanguageProvider>{ui}</LanguageProvider>);

describe("holiday header accents, light version (Phase 0)", () => {
    it("full version: 22 animated bulbs", () => {
        const { container } = wrap(<HeaderLights mode="christmas" />);
        expect(container.querySelectorAll(".nx-holi-bulb")).toHaveLength(22);
        expect(container.querySelector(".nx-holi-lite")).toBeNull();
        expect(container.querySelector("[data-holiday-lite]")).toBeNull();
    });

    it("light version: fewer elements and the no-animation class", () => {
        const { container } = wrap(<HeaderLights mode="christmas" lite />);
        expect(container.querySelectorAll(".nx-holi-bulb")).toHaveLength(12);
        expect(container.querySelector(".nx-holi-lite")).not.toBeNull();
        expect(container.querySelector("[data-holiday-lite='true']")).not.toBeNull();
        // the stylesheet turns the animation off for that class
        expect(container.querySelector("style").textContent).toMatch(/\.nx-holi-lite[^}]*animation: none/);
    });

    it("light greeting is static (no fade animation class)", () => {
        const { container } = wrap(<HeaderLights mode="christmas" lite />);
        expect(screen.getByText("Merry Christmas")).toBeInTheDocument();
        expect(container.querySelector(".nx-holi-greet")).toBeNull();
    });

    it("New Year logo gets a still party hat, not the Santa hat", () => {
        const { container } = wrap(<LogoAccent mode="newyear" lite />);
        expect(container.querySelector("[data-holiday-party-hat]")).not.toBeNull();
        expect(container.querySelector("[data-holiday-hat], .nx-holi-glint")).toBeNull();
    });
});
