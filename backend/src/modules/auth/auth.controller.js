const { validationResult } = require("express-validator");
const authService = require("./auth.service");
const { t } = require("../../i18n");
const loginService = require("./login.service");
const accountStatusCache = require("./accountStatusCache");
const { MINIMUM_AGE, ageFromDateOfBirth } = require("../../utils/age");
const authRepository = require("./auth.repository");
const usernameService = require("../account/username.service");
const googleService = require("./google.service");
const passwordResetService = require("./passwordReset.service");
const otpService = require("../otp/otp.service");
const auditService = require("../audit/audit.service");
const adminNotificationService = require("../adminNotification/adminNotification.service");
const { sessionCookieOptions, csrfCookieOptions } = require("../../utils/sessionCookie");
const { generateCsrfToken } = require("../../middleware/csrf.middleware");
const { logAuthAttempt, reasonFor } = require("./authEvents");

exports.register = async (req, res) => {
    try {
        const errors = validationResult(req);

        if (!errors.isEmpty()) {
            return res.status(400).json({
                success: false,
                errors: errors.array()
            });
        }

        const result = await authService.register(req.body, req.files);

        auditService.logFromRequest(req, {
            userId: result.userId,
            eventType: "user_registered",
            description: `New ${req.body.role || "buyer"} account registered`,
            metadata: { role: req.body.role || "buyer" }
        });

        adminNotificationService.notify({
            type: "user_registered",
            category: "account",
            severity: "info",
            title: "New account registered",
            message: `A new ${req.body.role || "buyer"} account was registered (${req.body.email}).`,
            metadata: { role: req.body.role || "buyer", email: req.body.email },
            relatedUserId: result.userId
        });

        res.status(201).json({
            success: true,
            message: "User registered successfully.",
            data: result
        });

    } catch (error) {
        res.status(error.status || 400).json({
            success: false,
            message: error.code ? t(req.locale, `errors.${error.code}`) : error.message
        });
    }
};

// GET /auth/username-available?username=... - public and rate-limited (see
// usernameCheckLimiter). Never reveals anything beyond "free or not".
exports.usernameAvailable = async (req, res) => {
    try {
        const username = typeof req.query.username === "string" ? req.query.username : "";
        const result = await usernameService.checkAvailability(username);
        res.set("Cache-Control", "no-store");
        return res.json({ success: true, data: result });
    } catch (error) {
        return res.status(error.status || 400).json({
            success: false,
            message: error.code ? t(req.locale, `errors.${error.code}`) : error.message
        });
    }
};

//  of login: email + password. Never returns a session token -
// only a masked email + pre-auth token, once an OTP has been emailed.
exports.login = async (req, res) => {
    try {
        const { email, password } = req.body;

        const result = await loginService.login(email, password);

        logAuthAttempt(req, { endpoint: "login", outcome: "success", reason: "otp_sent", email });

        res.json({
            success: true,
            message: "Enter the code we emailed you to finish signing in.",
            data: result
        });

    } catch (error) {
        const reason = reasonFor(error);

        logAuthAttempt(req, { endpoint: "login", outcome: "failure", reason, email: req.body.email });

        auditService.logFromRequest(req, {
            eventType: "login_failed",
            description: `Failed login attempt for ${req.body.email || "unknown email"}`,
            metadata: { email: req.body.email, stage: "password", reason }
        });

        if (error.retryAfterSeconds) {
            res.set("Retry-After", String(error.retryAfterSeconds));
        }

        res.status(error.status || 401).json({
            success: false,
            message: error.code ? t(req.locale, `errors.${error.code}`, error.params) : error.message,
            ...(error.code ? { code: error.code } : {}),
            ...(error.code === "ACCOUNT_SUSPENDED" ? { data: { reason: error.reason || null } } : {}),
            ...(error.retryAfterSeconds ? { data: { retryAfterSeconds: error.retryAfterSeconds } } : {})
        });
    }
};

// of login: OTP verification. Only here is a real session issued.
exports.verifyLoginOtp = async (req, res) => {
    try {
        const { pre_auth_token, code } = req.body;

        const result = await loginService.verifyLoginOtp(pre_auth_token, code);

        logAuthAttempt(req, { endpoint: "login_otp_verify", outcome: "success", userId: result.user?.id });

        auditService.logFromRequest(req, {
            userId: result.user?.id,
            eventType: "login_success",
            description: "User signed in",
            metadata: { role: result.user?.role }
        });

        // (Testing & Session Hardening): the session token now
        // travels as an httpOnly cookie rather than in the response body
        // - keeping it out of reach of any JS running on the page (a
        // successful XSS can no longer just read it out of localStorage
        // and exfiltrate it). A second, deliberately readable cookie
        // carries a CSRF token the frontend must echo back on mutating
        // requests - see csrf.middleware.js.
        //
        // BUT: that cookie is set by this response, which in production
        // is a cross-origin request (frontend on nexoramarketplace.online,
        // this API on an onrender.com subdomain - see sessionCookie.js).
        // A cookie set via a cross-origin response is stored under THIS
        // origin, not the frontend's - document.cookie on the frontend's
        // own pages can never see it, regardless of httpOnly. So the
        // cookie still gets set (the browser auto-attaches it to future
        // requests to this API, which works fine cross-site with
        // SameSite=None), but the frontend now also gets the same value
        // here, in the response body, which IS same-origin-protected
        // (no more readable to a cross-site attacker than the cookie
        // approach was) and doesn't depend on cross-origin cookie storage
        // at all. See api/client.js's in-memory csrfToken.
        res.cookie("nexora_session", result.token, sessionCookieOptions());
        const csrfToken = generateCsrfToken();
        res.cookie("nexora_csrf", csrfToken, csrfCookieOptions());

        res.json({
            success: true,
            message: "Login successful",
            data: { user: result.user, csrfToken }
        });

    } catch (error) {
        const reason = reasonFor(error);

        logAuthAttempt(req, { endpoint: "login_otp_verify", outcome: "failure", reason });

        auditService.logFromRequest(req, {
            eventType: "login_failed",
            description: "Failed login attempt (invalid or expired OTP)",
            metadata: { stage: "otp", reason }
        });

        if (error.retryAfterSeconds) {
            res.set("Retry-After", String(error.retryAfterSeconds));
        }

        res.status(error.status || 401).json({
            success: false,
            message: error.code ? t(req.locale, `errors.${error.code}`, error.params) : error.message,
            ...(error.retryAfterSeconds ? { data: { retryAfterSeconds: error.retryAfterSeconds } } : {})
        });
    }
};

exports.resendLoginOtp = async (req, res) => {
    try {
        // (OTP resend/expiry UX) - previously discarded, so the
        // frontend had no way to restart its countdown after a resend.
        const { expiresInSeconds, userId, delivered, channel } = await loginService.resendLoginOtp(
            req.body.pre_auth_token,
            req.body.channel
        );

        logAuthAttempt(req, { endpoint: "login_otp_resend", outcome: delivered ? "success" : "failure", userId, reason: delivered ? undefined : "code_not_delivered" });

        // A failed channel is still a 200 so the user can pick another one
        // straight away; the message tells them what happened.
        res.json({
            success: true,
            message: delivered
                ? "A new code has been sent."
                : t(req.locale, "otp.channelFailed", { channel: t(req.locale, `otp.channelName.${channel}`) }),
            data: { expiresInSeconds, delivered, channel }
        });

    } catch (error) {
        logAuthAttempt(req, { endpoint: "login_otp_resend", outcome: "failure", reason: reasonFor(error) });

        if (error.retryAfterSeconds) {
            res.set("Retry-After", String(error.retryAfterSeconds));
        }

        res.status(error.status || 400).json({
            success: false,
            message: error.code ? t(req.locale, `errors.${error.code}`, error.params) : error.message,
            ...(error.retryAfterSeconds ? { data: { retryAfterSeconds: error.retryAfterSeconds } } : {})
        });
    }
};

// Always responds success regardless of whether the email exists -
// see passwordReset.service.js for why (prevents email enumeration).
exports.forgotPassword = async (req, res) => {
    // (OTP resend/expiry UX) - defaults to the same fixed
    // constant requestPasswordReset would have returned, so a thrown/
    // swallowed error below still gives the frontend a valid countdown
    // instead of `undefined` - it never varies with whether the account
    // exists, so this stays safe for the anti-enumeration guarantee
    // above.
    let expiresInSeconds = otpService.OTP_EXPIRY_SECONDS;
    let channelUnavailable = false;
    try {
        ({ expiresInSeconds, channelUnavailable } = await passwordResetService.requestPasswordReset(req.body.email, req.body.channel));
    } catch (error) {
        // Swallowed deliberately - an OTP send failure here shouldn't
        // reveal anything different to the caller than the happy path.
    }

    res.json({
        success: true,
        message: "If an account exists for that email, we've sent a reset code.",
        data: { expiresInSeconds, channelUnavailable }
    });
};

exports.resetPassword = async (req, res) => {
    try {
        await passwordResetService.resetPassword(req.body.email, req.body.code, req.body.new_password);

        res.json({ success: true, message: "Password reset. You can now sign in." });

    } catch (error) {
        res.status(error.status || 400).json({
            success: false,
            message: error.code ? t(req.locale, `errors.${error.code}`) : error.message
        });
    }
};

// (Testing & Session Hardening): logout is now a real endpoint
// rather than a purely client-side "forget the token" - the session
// cookie is httpOnly, so no amount of frontend JS can clear it; only a
// Set-Cookie response from the server (via res.clearCookie, which
// re-sends the cookie with an already-expired maxAge) actually removes
// it from the browser. res.clearCookie requires the exact same
// path/sameSite/secure options used when the cookie was set, or the
// browser treats it as a different cookie and leaves the real one alone
// - reusing sessionCookieOptions()/csrfCookieOptions() from login.
exports.logout = (req, res) => {
    res.clearCookie("nexora_session", sessionCookieOptions());
    res.clearCookie("nexora_csrf", csrfCookieOptions());
    res.json({ success: true, message: "Signed out." });
};

// (Testing & Session Hardening): with the session token no
// longer readable by frontend JS, the frontend can't just check "is
// there a token in localStorage" to know if someone's still signed in -
// it has to ask the server. AuthContext calls this on app load; a 401
// here (handled by auth.middleware, mounted on this route) means the
// cookie is missing, expired, or was invalidated (password change,
// suspension, etc.) exactly as it would for any other authenticated
// request.
exports.me = async (req, res) => {
    const user = await authRepository.findById(req.user.id);
    if (!user) {
        return res.status(401).json({ success: false, message: t(req.locale, "common.unauthorized") });
    }
    delete user.password;
    // Re-hydrates api/client.js's in-memory CSRF token on page load/reload
    // (that value doesn't survive a reload since it's memory-only - see
    // verifyLoginOtp above for why it can't just be read back out of the
    // cookie on the frontend). This isn't minting a new token, just
    // echoing back whatever nexora_csrf the browser already sent on this
    // request - the backend can read that fine either way, since the
    // restriction is specifically on cross-origin document.cookie access
    // from the frontend's own JS, not on the backend reading its own
    // cookies.
    res.json({ success: true, data: { user, csrfToken: req.cookies?.nexora_csrf || null } });
};

// GET /auth/csrf - re-issues the nexora_csrf cookie for a session that is
// still valid but whose CSRF cookie was cleared (Safari ITP, long idle).
// Requires authMiddleware, so an anonymous caller cannot mint tokens. The
// token is also returned in the body, matching login (see the comment there).
exports.csrfRefresh = async (req, res) => {
    const csrfToken = generateCsrfToken();
    res.cookie("nexora_csrf", csrfToken, csrfCookieOptions());
    res.set("Cache-Control", "no-store");
    return res.json({ success: true, data: { csrfToken } });
};


// ---- Google sign-in / sign-up (round 5, phase 7) ---------------------------

// Sets the session exactly like verifyLoginOtp: httpOnly session cookie plus the
// readable CSRF cookie, with the CSRF value also returned in the body (the
// frontend can't read cross-origin cookies - see verifyLoginOtp's comment).
const startSession = (req, res, result, endpoint) => {
    logAuthAttempt(req, { endpoint, outcome: "success", userId: result.user?.id });

    auditService.logFromRequest(req, {
        userId: result.user?.id,
        eventType: "login_success",
        description: "User signed in with Google",
        metadata: { role: result.user?.role, provider: "google", linked: Boolean(result.linked) }
    });

    res.cookie("nexora_session", result.token, sessionCookieOptions());
    const csrfToken = generateCsrfToken();
    res.cookie("nexora_csrf", csrfToken, csrfCookieOptions());

    return csrfToken;
};

const googleError = (req, res, error, endpoint) => {
    logAuthAttempt(req, { endpoint, outcome: "failure", reason: reasonFor(error) });

    if (error.retryAfterSeconds) {
        res.set("Retry-After", String(error.retryAfterSeconds));
    }

    res.status(error.status || 400).json({
        success: false,
        message: error.code ? t(req.locale, `errors.${error.code}`, error.params) : error.message,
        ...(error.code ? { code: error.code } : {}),
        ...(error.code === "ACCOUNT_SUSPENDED" ? { data: { reason: error.reason || null } } : {}),
        ...(error.retryAfterSeconds ? { data: { retryAfterSeconds: error.retryAfterSeconds } } : {})
    });
};

// POST /auth/google { credential, mode? }
//   mode "signin" (default): known Google user -> session; new user -> ticket.
//   mode "prefill": seller / delivery-agent registration - name + email only.
exports.googleSignIn = async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ success: false, errors: errors.array() });
        }

        if (req.body.mode === "prefill") {
            const result = await googleService.prefill(req.body.credential);
            return res.json({ success: true, data: result });
        }

        const result = await googleService.signIn(req.body.credential);

        if (result.status === "needs_profile") {
            return res.json({ success: true, data: result });
        }

        const csrfToken = startSession(req, res, result, "google_signin");
        return res.json({ success: true, message: "Login successful", data: { status: "signed_in", user: result.user, csrfToken } });
    } catch (error) {
        return googleError(req, res, error, "google_signin");
    }
};

// POST /auth/google/complete { ticket, phone, username, terms_accepted, referral_code }
exports.googleComplete = async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ success: false, errors: errors.array() });
        }

        const result = await googleService.complete(req.body);

        auditService.logFromRequest(req, {
            userId: result.userId,
            eventType: "user_registered",
            description: "New buyer account registered with Google",
            metadata: { role: "buyer", provider: "google" }
        });

        adminNotificationService.notify({
            type: "user_registered",
            category: "account",
            severity: "info",
            title: "New account registered",
            message: `A new buyer account was registered with Google (${result.user?.email}).`,
            metadata: { role: "buyer", email: result.user?.email, provider: "google" },
            relatedUserId: result.userId
        });

        const csrfToken = startSession(req, res, result, "google_complete");
        return res.status(201).json({ success: true, message: "User registered successfully.", data: { status: "signed_in", user: result.user, csrfToken } });
    } catch (error) {
        return googleError(req, res, error, "google_complete");
    }
};

// POST /auth/age-verification { date_of_birth: "YYYY-MM-DD" }
exports.verifyAge = async (req, res) => {
    const age = ageFromDateOfBirth(req.body?.date_of_birth);
    if (age === null) {
        return res.status(400).json({ success: false, code: "INVALID_DATE_OF_BIRTH", message: t(req.locale, "errors.INVALID_DATE_OF_BIRTH") });
    }

    const user = await authRepository.findById(req.user.id);
    if (!user) {
        return res.status(401).json({ success: false, message: t(req.locale, "common.unauthorized") });
    }
    if (user.age_restricted_at || (!user.age_verified_at && age < MINIMUM_AGE)) {
        await authRepository.restrictForAge(user.id);
        accountStatusCache.invalidate(user.id);
        return res.status(403).json({ success: false, code: "AGE_RESTRICTED", message: t(req.locale, "errors.AGE_RESTRICTED") });
    }

    if (!user.age_verified_at) {
        await authRepository.saveAgeVerification(user.id, req.body.date_of_birth);
        accountStatusCache.invalidate(user.id);
        auditService.logFromRequest(req, { userId: user.id, eventType: "age_verified", description: "Account confirmed it meets the minimum age" });
    }
    return res.json({ success: true, data: { age_verified: true } });
};
