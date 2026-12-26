import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import BarChart from "../../src/components/BarChart";
import LineChart from "../../src/components/LineChart";
import { toCsv, chartSummary } from "../../src/utils/chartData";

const data = [{ day: "Mon", amount: 10 }, { day: "Tue", amount: 30 }];

describe.each([["BarChart", BarChart], ["LineChart", LineChart]])("%s", (_name, Chart) => {
    it("shows totals and reads out the chosen point", () => {
        render(<Chart data={data} labelKey="day" valueKey="amount" />);
        expect(screen.getByText("Total").nextSibling).toHaveTextContent("40");
        fireEvent.click(screen.getByRole("button", { name: "Tue · 30" }));
        expect(screen.getByText("Tue · 30")).toBeInTheDocument();
    });

    it("moves between points with the arrow keys", () => {
        render(<Chart data={data} labelKey="day" valueKey="amount" />);
        const first = screen.getByRole("button", { name: "Mon · 10" });
        first.focus();
        fireEvent.keyDown(first, { key: "ArrowRight" });
        expect(screen.getByRole("button", { name: "Tue · 30" })).toHaveFocus();
    });

    it("shows the numbers as a table on request", () => {
        render(<Chart data={data} labelKey="day" valueKey="amount" />);
        expect(screen.queryByRole("table")).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Show numbers" }));
        expect(screen.getAllByRole("row")).toHaveLength(3);
    });

    it("handles no data", () => {
        render(<Chart data={[]} labelKey="day" valueKey="amount" />);
        expect(screen.getByText("No data to display.")).toBeInTheDocument();
    });
});

describe("chart data helpers", () => {
    it("summarises the series", () => {
        expect(chartSummary([{ value: 10 }, { value: 30 }])).toEqual({ total: 40, average: 20, max: 30, peak: 1 });
    });

    it("escapes CSV cells and neutralises formulas", () => {
        expect(toCsv([["=1+1", "a,b", -5]])).toBe("'=1+1,\"a,b\",-5");
    });
});
