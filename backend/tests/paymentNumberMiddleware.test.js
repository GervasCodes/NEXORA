jest.mock("../src/modules/paymentNumber/paymentNumber.service", () => ({ resolve: jest.fn() }));
const service = require("../src/modules/paymentNumber/paymentNumber.service");
const middleware = require("../src/modules/paymentNumber/paymentNumber.middleware");

const res = () => ({ status: jest.fn().mockReturnThis(), json: jest.fn() });
beforeEach(() => jest.resetAllMocks());

test("fills phone from an owned saved number", async () => {
    service.resolve.mockResolvedValue("+255754000123");
    const req = { user: { id: 5 }, body: { paymentNumberId: 1 } };
    const next = jest.fn();
    await middleware(req, res(), next);
    expect(req.body.phone).toBe("+255754000123");
    expect(next).toHaveBeenCalled();
});
test("rejects a number the user does not own", async () => {
    service.resolve.mockRejectedValue(new Error("Payment number not found"));
    const response = res();
    const next = jest.fn();
    await middleware({ user: { id: 5 }, body: { paymentNumberId: 9 } }, response, next);
    expect(response.status).toHaveBeenCalledWith(400);
    expect(next).not.toHaveBeenCalled();
});
