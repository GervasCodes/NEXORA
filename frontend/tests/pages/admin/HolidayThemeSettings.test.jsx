import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

const mockGet = vi.fn();
const mockPut = vi.fn();
vi.mock("../../../src/api/client", () => ({
    default: { get: (...a) => mockGet(...a), put: (...a) => mockPut(...a) },
    extractErrorMessage: (e) => e?.message || "error"
}));

import HolidayThemeSettings from "../../../src/components/admin/HolidayThemeSettings";
import AdminSettings from "../../../src/pages/admin/AdminSettings";

const baseProps = {
    enabled: false, onEnabledChange: () => {}, mode: "auto", onModeChange: () => {},
    startDate: "", onStartDateChange: () => {}, endDate: "", onEndDateChange: () => {}, status: null
};

describe("HolidayThemeSettings card", () => {
    it("shows the switch state and fires onEnabledChange", async () => {
        const onEnabledChange = vi.fn();
        render(<HolidayThemeSettings {...baseProps} onEnabledChange={onEnabledChange} />);
        const toggle = screen.getByRole("switch", { name: "Holiday theme on or off" });
        expect(toggle).toHaveAttribute("aria-checked", "false");
        await userEvent.click(toggle);
        expect(onEnabledChange).toHaveBeenCalledWith(true);
    });

    it("offers auto, christmas and newyear modes", () => {
        render(<HolidayThemeSettings {...baseProps} />);
        const values = screen.getAllByRole("option").map((o) => o.value);
        expect(values).toEqual(["auto", "christmas", "newyear"]);
    });

    it("explains the kill switch when HOLIDAY_THEME_FORCE_OFF wins", () => {
        render(<HolidayThemeSettings {...baseProps} enabled status={{ active: false, mode: null, reason: "forced_off", today: "2026-12-13", timezone: "Africa/Dar_es_Salaam" }} />);
        expect(screen.getByTestId("holiday-theme-status")).toHaveTextContent("Off");
        expect(screen.getByTestId("holiday-theme-status")).toHaveTextContent("HOLIDAY_THEME_FORCE_OFF");
    });

    it("shows the active mode and today's date in the platform time zone", () => {
        render(<HolidayThemeSettings {...baseProps} enabled status={{ active: true, mode: "christmas", reason: "season", today: "2026-12-13", timezone: "Africa/Dar_es_Salaam" }} />);
        expect(screen.getByTestId("holiday-theme-status")).toHaveTextContent("On: Christmas");
        expect(screen.getByTestId("holiday-theme-status")).toHaveTextContent("Africa/Dar_es_Salaam: 2026-12-13");
    });

    it("warns when the end date is before the start date", () => {
        render(<HolidayThemeSettings {...baseProps} startDate="2026-12-20" endDate="2026-12-10" />);
        expect(screen.getByRole("alert")).toHaveTextContent("can't be before");
    });
});

describe("AdminSettings: holiday theme is saved with the normal form", () => {
    const settings = {
        commission_rate: 10, commission_rate_max: 30, rider_delivery_fee: 2000, usd_exchange_rate: 2600,
        approved_document_retention_days: 0, max_quantity_per_cart_line: 500, max_cart_line_items: 100,
        username_blocklist: "", sponsorship_daily_rate: 1000, featured_store_daily_rate: 1000,
        ai_enabled: "false", ai_daily_token_cap_per_user: 1000, ai_monthly_token_cap_per_user: 1000,
        ai_daily_token_cap_global: 1000, ai_monthly_token_cap_global: 1000,
        delivery_distance_bands: { bands: [{ up_to_km: 3, fee: 2000 }], per_km_beyond: 0 },
        holiday_theme_enabled: "false", holiday_theme_mode: "auto",
        holiday_theme_start_date: "", holiday_theme_end_date: "",
        holiday_theme_status: { active: false, mode: null, reason: "disabled", today: "2026-12-13", timezone: "Africa/Dar_es_Salaam" },
        setting_meta: {}, settings_loaded_at: "2026-12-13T00:00:00Z"
    };

    beforeEach(() => {
        mockGet.mockReset();
        mockPut.mockReset();
        mockGet.mockResolvedValue({ data: { data: settings } });
        mockPut.mockResolvedValue({ data: {} });
    });

    it("accepts whole-kilometre delivery bands (3 km, 5 km) so Save is not blocked by the browser", async () => {
        render(<MemoryRouter><AdminSettings /></MemoryRouter>);
        await screen.findByRole("switch", { name: "Holiday theme on or off" });
        const form = screen.getByRole("button", { name: "Save settings" }).closest("form");
        expect(Array.from(form.elements).filter((el) => el.checkValidity && !el.checkValidity())).toHaveLength(0);
    });

    it("sends the holiday fields the admin changed", async () => {
        render(<MemoryRouter><AdminSettings /></MemoryRouter>);
        const toggle = await screen.findByRole("switch", { name: "Holiday theme on or off" });
        await userEvent.click(toggle);
        await userEvent.selectOptions(screen.getByLabelText("Mode"), "christmas");
        await userEvent.click(screen.getByRole("button", { name: "Save settings" }));

        await waitFor(() => expect(mockPut).toHaveBeenCalled());
        const [url, body] = mockPut.mock.calls[0];
        expect(url).toBe("/admin/settings");
        expect(body).toMatchObject({
            holiday_theme_enabled: true,
            holiday_theme_mode: "christmas",
            holiday_theme_start_date: "",
            holiday_theme_end_date: ""
        });
    });
});
