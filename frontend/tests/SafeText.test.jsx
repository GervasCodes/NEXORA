import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import SafeText from "../src/components/ai/SafeText";

test("renders lists and in-app links, never raw HTML", () => {
    const { container } = render(<SafeText text={"- see /orders.\n- <img src=x> javascript:alert(1)"} />);
    expect(container.querySelectorAll("li")).toHaveLength(2);
    expect(screen.getByRole("link").getAttribute("href")).toBe("/orders");
    expect(container.querySelector("img")).toBeNull();
});
