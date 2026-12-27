const logger = require("./logger");

const GENERIC = "Something went wrong on our side. Please try again.";

// Database, network and programming errors. Their text can expose table
// names or hosts, and it is our fault, not the client's.
function isInternal(error) {
    if (!error) return false;
    if (error instanceof TypeError || error instanceof ReferenceError) return true;
    if (error.sql || error.sqlState || error.errno || error.severity || error.isAxiosError) return true;
    const code = String(error.code || "");
    if (/^(ER_|PROTOCOL_)/.test(code) || /^E[A-Z]+$/.test(code)) return true;
    if (/^(?=.*\d)[0-9A-Z]{5}$/.test(code)) return true; // PostgreSQL SQLSTATE
    return /timeout exceeded when trying to connect|Connection terminated/i.test(String(error.message));
}

// Use as `res.status(400).json({ message: publicMessage(res, error) })`.
// An internal error is logged in full and the response becomes a 500.
function publicMessage(res, error) {
    if (!isInternal(error)) return error.message;
    logger.error({ err: error, url: res.req?.originalUrl }, "request failed with an internal error");
    res.statusCode = 500;
    return GENERIC;
}

module.exports = publicMessage;
module.exports.isInternal = isInternal;
