jest.mock("../src/config/db", () => ({ query: jest.fn() }));
jest.mock("../src/modules/otp/otp.service", () => ({ verifyOtp: jest.fn() }));
jest.mock("../src/modules/audit/audit.service", () => ({ log: jest.fn() }));
const db = require("../src/config/db");
const otp = require("../src/modules/otp/otp.service");
const service = require("../src/modules/paymentNumber/paymentNumber.service");

beforeEach(() => jest.resetAllMocks());

test("masks numbers", async () => {
    db.query.mockResolvedValue([[{ id: 1, phone: "+255754000123", is_default: 1 }]]);
    const [n] = await service.list(5);
    expect(n.masked).toBe("+255 7** *** 123");
    expect(n.network).toBe("mpesa");
});
test("another user's number is not usable", async () => {
    db.query.mockResolvedValue([[]]);
    await expect(service.resolve(5, { paymentNumberId: 9 })).rejects.toThrow("not found");
});
test("code cannot verify a row it was not sent for", async () => {
    db.query.mockResolvedValue([[{ id: 1, code_pending: 0 }]]);
    await expect(service.verify(5, 1, "123456")).rejects.toThrow("new code");
    expect(otp.verifyOtp).not.toHaveBeenCalled();
});
test("use once and fallback", async () => {
    expect(await service.resolve(5, { phone: "0754000123" })).toBe("+255754000123");
    expect(await service.resolve(5, {}, "+255680000000")).toBe("+255680000000");
});
