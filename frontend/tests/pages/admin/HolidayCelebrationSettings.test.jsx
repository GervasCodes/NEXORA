import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const previewCelebration = vi.fn();
vi.mock("../../../src/context/HolidayContext", () => ({
    useHoliday: () => ({ previewCelebration })
}));

import HolidayThemeSettings from "../../../src/components/admin/HolidayThemeSettings";

const baseProps = {
    enabled: true, onEnabledChange: () => {}, mode: "auto", onModeChange: () => {},
    startDate: "", onStartDateChange: () => {}, endDate: "", onEndDateChange: () => {},
    celebrationEnabled: true, onCelebrationEnabledChange: () => {}, status: null
};
const status = (celebration, extra = {}) => ({
    active: true, mode: "newyear", reason: "season", today: "2026-12-31", timezone: "Africa/Dar_es_Salaam",
    celebration, ...extra
});

beforeEach(() => previewCelebration.mockReset());

describe("HolidayThemeSettings: New Year celebration controls", () => {
    it("Preview the celebration calls previewCelebration", async () => {
        render(<HolidayThemeSettings {...baseProps} />);
        await userEvent.click(screen.getByRole("button", { name: "Preview the celebration" }));
        expect(previewCelebration).toHaveBeenCalledTimes(1);
    });

    it("the celebration switch sends the opposite value", async () => {
        const onChange = vi.fn();
        const { rerender } = render(<HolidayThemeSettings {...baseProps} onCelebrationEnabledChange={onChange} />);
        const toggle = screen.getByRole("switch", { name: "New Year celebration on or off" });
        expect(toggle).toHaveAttribute("aria-checked", "true");
        await userEvent.click(toggle);
        expect(onChange).toHaveBeenLastCalledWith(false);

        rerender(<HolidayThemeSettings {...baseProps} celebrationEnabled={false} onCelebrationEnabledChange={onChange} />);
        expect(screen.getByRole("switch", { name: "New Year celebration on or off" })).toHaveAttribute("aria-checked", "false");
        await userEvent.click(screen.getByRole("switch", { name: "New Year celebration on or off" }));
        expect(onChange).toHaveBeenLastCalledWith(true);
    });

    it("does not touch the holiday theme switch", async () => {
        const onEnabledChange = vi.fn();
        render(<HolidayThemeSettings {...baseProps} onEnabledChange={onEnabledChange} />);
        await userEvent.click(screen.getByRole("switch", { name: "New Year celebration on or off" }));
        expect(onEnabledChange).not.toHaveBeenCalled();
    });

    it("shows the countdown phase", () => {
        render(<HolidayThemeSettings {...baseProps} status={status({ phase: "countdown" })} />);
        const el = screen.getByTestId("holiday-celebration-status");
        expect(el).toHaveTextContent("showing the countdown to midnight");
        expect(el).not.toHaveTextContent("switch above is off");
    });

    it("shows the celebration phase", () => {
        render(<HolidayThemeSettings {...baseProps} status={status({ phase: "celebration" })} />);
        expect(screen.getByTestId("holiday-celebration-status")).toHaveTextContent("will play once per device (1-10 January)");
    });

    it("says it is not scheduled for any other phase", () => {
        render(<HolidayThemeSettings {...baseProps} status={status({ phase: "none" })} />);
        expect(screen.getByTestId("holiday-celebration-status")).toHaveTextContent("not scheduled today");
    });

    it("adds the note when the celebration switch is off", () => {
        render(<HolidayThemeSettings {...baseProps} celebrationEnabled={false} status={status({ phase: "celebration" }, { celebrationEnabled: false })} />);
        expect(screen.getByTestId("holiday-celebration-status")).toHaveTextContent("(The celebration switch above is off.)");
    });

    it("omits the status line when the server sent no celebration", () => {
        render(<HolidayThemeSettings {...baseProps} status={status(undefined)} />);
        expect(screen.queryByTestId("holiday-celebration-status")).toBeNull();
    });
});
