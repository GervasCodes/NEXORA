const { t } = require("../i18n");
const logger = require("../utils/logger");

// Multer reports its own failures (file too large, unexpected field, our
// fileFilter rejecting a type) as plain errors with no status, which used to
// surface as a 500 with a raw key as the message. Map them to what they mean.
const MULTER_CODES = {
    LIMIT_FILE_SIZE: { status: 413, code: "UPLOAD_TOO_LARGE" },
    LIMIT_FILE_COUNT: { status: 400, code: "UPLOAD_TOO_MANY" },
    LIMIT_UNEXPECTED_FILE: { status: 400, code: "UPLOAD_BAD_FIELD" }
};
const normalizeUploadError = (err) => {
    if (err && err.name === "MulterError" && MULTER_CODES[err.code]) {
        return Object.assign(err, MULTER_CODES[err.code]);
    }
    // fileFilter rejections are plain Errors thrown with cb(new Error(...)).
    if (err && !err.status && !err.code && /^(Only .* files are allowed|That file type isn't supported)/.test(err.message || "")) {
        return Object.assign(err, { status: 415, code: "UPLOAD_BAD_TYPE" });
    }
    return err;
};

module.exports = (rawErr, req, res, next) => {
    const err = normalizeUploadError(rawErr);
    const status = err.status || 500;
    // 5xx is unexpected (bug, provider outage, DB blip) - error level.
    // 4xx is an expected/handled case (validation, not-found, auth) -
    // still worth a log line for debugging, but not the same "something
    // is broken" signal, so it's logged at warn instead. Sentry
    // reporting for the 5xx case is handled separately by
    // Sentry.setupExpressErrorHandler in app.js, which runs before this
    // middleware - this file's job is just structured logging.
    const log = status >= 500 ? logger.error : logger.warn;
    log({ err, status, path: req.originalUrl, method: req.method, reqId: req.id }, err.code || err.message);

    // Services increasingly throw `Object.assign(new Error(...), { code, status })`
    // (see notification.service.js, account errors, etc.) so the message shown
    // to the client can be translated via req.locale. Anything still throwing a
    // plain Error (message only, no code) falls back to that raw message, same
    // as before this existed.
    const message = err.code ? t(req.locale, `errors.${err.code}`) : (err.message || t(req.locale, "common.internalError"));

    // `code` lets the client pick a specific, translated message (e.g. upload
    // errors) instead of guessing from the text. Only machine-style codes are
    // exposed (UPPER_SNAKE), never raw library error names.
    const body = { success: false, message };
    if (typeof err.code === "string" && /^[A-Z][A-Z0-9_]+$/.test(err.code)) body.code = err.code;
    res.status(status).json(body);
};
