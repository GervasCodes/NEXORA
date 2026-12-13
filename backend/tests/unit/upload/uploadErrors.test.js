const errorHandler = require("../../../src/middleware/errorHandler");
const { validateFileContent } = require("../../../src/middleware/fileContentValidation.middleware");

jest.mock("../../../src/utils/logger", () => {
    const l = { warn: jest.fn(), error: jest.fn(), info: jest.fn(), child: () => l };
    return l;
});

const mockRes = () => {
    const res = {};
    res.status = jest.fn().mockReturnValue(res);
    res.json = jest.fn().mockReturnValue(res);
    return res;
};
const run = (err, locale = "en") => {
    const res = mockRes();
    errorHandler(err, { locale, originalUrl: "/x", method: "POST", id: "r1" }, res, jest.fn());
    return res;
};

describe("upload errors reach the client with a status and a code", () => {
    it("maps a multer size-limit error to 413 UPLOAD_TOO_LARGE instead of a 500", () => {
        const err = Object.assign(new Error("File too large"), { name: "MulterError", code: "LIMIT_FILE_SIZE" });
        const res = run(err);
        expect(res.status).toHaveBeenCalledWith(413);
        expect(res.json).toHaveBeenCalledWith({ success: false, message: "That file is too large.", code: "UPLOAD_TOO_LARGE" });
    });

    it("translates the message to Kiswahili", () => {
        const err = Object.assign(new Error("x"), { name: "MulterError", code: "LIMIT_FILE_SIZE" });
        expect(run(err, "sw").json.mock.calls[0][0].message).toBe("Faili hiyo ni kubwa mno.");
    });

    it("maps a fileFilter rejection to 415 UPLOAD_BAD_TYPE", () => {
        const res = run(new Error("Only image files are allowed."));
        expect(res.status).toHaveBeenCalledWith(415);
        expect(res.json.mock.calls[0][0].code).toBe("UPLOAD_BAD_TYPE");
    });

    it("keeps DIRECT_UPLOAD_UNAVAILABLE as a 503 and now exposes its code", () => {
        const err = Object.assign(new Error("Direct media upload is not configured"), { status: 503, code: "DIRECT_UPLOAD_UNAVAILABLE" });
        const res = run(err);
        expect(res.status).toHaveBeenCalledWith(503);
        expect(res.json.mock.calls[0][0]).toMatchObject({ code: "DIRECT_UPLOAD_UNAVAILABLE", message: expect.stringContaining("temporarily unavailable") });
    });

    it("only exposes machine-style codes in the response body", () => {
        const res = run(Object.assign(new Error("boom"), { code: "ECONNRESET", status: 500 }));
        expect(res.json.mock.calls[0][0].code).toBe("ECONNRESET"); // machine-style code is fine
        const res2 = run(Object.assign(new Error("boom"), { code: "some thing" , status: 500 }));
        expect(res2.json.mock.calls[0][0]).not.toHaveProperty("code");
    });
});

describe("voice notes recorded in the browser pass the audio route", () => {
    const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00, 0x00, 0x00]);
    const mp4Audio = Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]); // ftyp isom
    const m4a = Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20]);
    const aac = Buffer.from([0xff, 0xf1, 0x50, 0x80, 0x00, 0x1f]);
    const check = async (allowed, file) => {
        const next = jest.fn();
        const res = mockRes();
        await validateFileContent(allowed)({ file: { fieldname: "audio", originalname: "v", ...file } }, res, next);
        return { next, res };
    };

    it("accepts audio/webm (Chrome/Android MediaRecorder)", async () => {
        const { next } = await check(["audio"], { mimetype: "audio/webm", buffer: webm });
        expect(next).toHaveBeenCalled();
    });
    it("accepts audio/mp4 (Safari/iOS MediaRecorder)", async () => {
        const { next } = await check(["audio"], { mimetype: "audio/mp4", buffer: mp4Audio });
        expect(next).toHaveBeenCalled();
    });
    it("still accepts M4A and ADTS AAC", async () => {
        expect((await check(["audio"], { mimetype: "audio/x-m4a", buffer: m4a })).next).toHaveBeenCalled();
        expect((await check(["audio"], { mimetype: "audio/aac", buffer: aac })).next).toHaveBeenCalled();
    });
    it("does not let an AVI through the audio route just because the client claims audio/*", async () => {
        const avi = Buffer.from("RIFF\x00\x00\x00\x00AVI LIST", "binary");
        const { res, next } = await check(["audio"], { mimetype: "audio/mpeg", buffer: avi });
        expect(next).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(400);
    });
    it("a webm video declared as video/webm is still rejected by the audio route", async () => {
        const { res, next } = await check(["audio"], { mimetype: "video/webm", buffer: webm });
        expect(next).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(400);
    });
    it("a webm video is still accepted by the video route", async () => {
        const { next } = await check(["video"], { mimetype: "video/webm", buffer: webm });
        expect(next).toHaveBeenCalled();
    });
});
