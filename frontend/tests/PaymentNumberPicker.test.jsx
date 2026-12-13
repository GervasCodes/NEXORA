import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import api from "../src/api/client";
import PaymentNumberPicker from "../src/components/payment/PaymentNumberPicker";

vi.mock("../src/api/client", () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }, extractErrorMessage: (e) => e.message }));
vi.mock("../src/context/LanguageContext", () => ({ useLanguage: () => ({ t: (k) => k }) }));

const saved = [{ id: 1, masked: "+255 7** *** 123", isDefault: true, verified: true }, { id: 2, masked: "+255 6** *** 456", isDefault: false, verified: true }];
beforeEach(() => {
    vi.resetAllMocks();
    api.get.mockResolvedValue({ data: { data: saved } });
});

test("pre-selects the default number without paying", async () => {
    const onChange = vi.fn();
    render(<PaymentNumberPicker value={{}} onChange={onChange} />);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ paymentNumberId: 1 }));
    expect(api.post).not.toHaveBeenCalled();
});
test("opens the new number field when required and nothing is saved", async () => {
    api.get.mockResolvedValue({ data: { data: [] } });
    const onChange = vi.fn();
    render(<PaymentNumberPicker value={{}} onChange={onChange} required />);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ phone: "" }));
});
test("removes only after a second tap", async () => {
    api.delete.mockResolvedValue({});
    render(<PaymentNumberPicker value={{}} onChange={() => {}} />);
    const [first] = await screen.findAllByText("payNumber.remove");
    fireEvent.click(first);
    expect(api.delete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("payNumber.confirmRemove"));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("/payment-numbers/1"));
});
