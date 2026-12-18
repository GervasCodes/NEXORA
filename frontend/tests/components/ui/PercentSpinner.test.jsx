import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import PercentSpinner from "../../../src/components/ui/PercentSpinner";

describe("PercentSpinner", () => {
    it("shows the percentage and exposes it to assistive tech", () => {
        render(<PercentSpinner value={42.4} label="Uploading" />);
        expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "42");
        expect(screen.getByText("42%")).toBeInTheDocument();
    });
    it("clamps out-of-range values", () => {
        render(<PercentSpinner value={180} />);
        expect(screen.getByText("100%")).toBeInTheDocument();
    });
    it("is an indeterminate spinner when no value is given", () => {
        render(<PercentSpinner />);
        expect(screen.getByRole("progressbar")).not.toHaveAttribute("aria-valuenow");
        expect(screen.queryByText(/%/)).toBeNull();
    });
});
