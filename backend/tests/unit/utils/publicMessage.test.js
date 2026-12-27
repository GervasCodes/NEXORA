const publicMessage = require("../../../src/utils/publicMessage");

const fakeRes = () => ({ statusCode: 400, req: { originalUrl: "/x" } });

describe("publicMessage", () => {
    it("passes a normal business error through", () => {
        const res = fakeRes();
        expect(publicMessage(res, new Error("Cart is empty"))).toBe("Cart is empty");
        expect(res.statusCode).toBe(400);
    });

    it.each([
        ["PostgreSQL", { code: "53300" }],
        ["MySQL", { code: "ER_NO_SUCH_TABLE" }],
        ["network", { code: "ETIMEDOUT" }]
    ])("hides a %s error and answers 500", (_name, extra) => {
        const res = fakeRes();
        const message = publicMessage(res, Object.assign(new Error("relation secret_table"), extra));
        expect(message).not.toContain("secret_table");
        expect(res.statusCode).toBe(500);
    });
});
