const jwt = require("jsonwebtoken");
const { t, resolveLocale } = require("../i18n");
const authRepository = require("../modules/auth/auth.repository");
const accountStatusCache = require("../modules/auth/accountStatusCache");
const { needsAgeVerification, isOpenWithoutAge } = require("./ageGate");

module.exports = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;

        // (Testing & Session Hardening): the frontend now sends
        // the session via an httpOnly cookie rather than a
        // JS-readable Bearer token (see sessionCookie.js / auth.controller.js).
        // Bearer support is kept alongside it deliberately, not just for
        // backward compat during the migration - it's also what lets a
        // non-browser API consumer (or this very backend's own test
        // suite, which authenticates via supertest with an explicit
        // header) authenticate without needing a cookie jar at all.
        // Bearer is checked first so an explicit header always wins over
        // an incidentally-present cookie.
        const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.split(" ")[1] : null;
        const token = bearerToken || req.cookies?.nexora_session;

        if (!token) {
            return res.status(401).json({
                success: false,
                message: t(req.locale, "common.unauthorized")
            });
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        // Short-lived tokens (login pre-auth, password-change reauth) carry
        // a `typ` claim and are only ever accepted by their own dedicated
        // endpoints - never as a general session token.
        if (decoded.typ) {
            return res.status(401).json({
                success: false,
                message: t(req.locale, "common.invalidToken")
            });
        }

        // (Soft Account Deletion): a session token stays valid for
        // 7 days (utils/generateToken.js) regardless of what happens to the
        // account afterward, so blocking login alone isn't enough - a
        // still-unexpired token from before the account was deleted (or
        // admin-deactivated) would otherwise keep working for the rest of
        // its 7 days. Re-check fresh from the database on every request
        // instead of trusting the JWT for this, same reasoning
        // requireApprovedSeller.middleware.js already uses for
        // verification status.
        // Phase 0: cached for a few seconds (see accountStatusCache.js). Suspension,
        // role change and password change call invalidate() so they apply at once
        // on this instance; other instances catch up within the TTL.
        const status = await accountStatusCache.get(decoded.id, () => authRepository.findAccountStatusById(decoded.id));

        if (!status || !status.is_active) {
            // A suspended account gets its own code + reason (rather than
            // the generic 401 below) so the frontend can route straight to
            // the full-screen suspended page instead of silently signing
            // the person out as if their session had merely expired - see
            // api/client.js's response interceptor.
            if (status && status.suspended_at) {
                return res.status(403).json({
                    success: false,
                    code: "ACCOUNT_SUSPENDED",
                    message: t(req.locale, "errors.ACCOUNT_SUSPENDED"),
                    data: { reason: status.suspension_reason || null }
                });
            }

            return res.status(401).json({
                success: false,
                message: t(req.locale, "common.unauthorized")
            });
        }

        // A password change (Settings' OTP flow, or forgotten-password
        // reset) bumps token_version in the same query that updates the
        // password (account.repository.js#updatePassword) - any token
        // signed before that bump no longer matches and is rejected here,
        // forcing a fresh login instead of staying valid for the rest of
        // its 7-day life. Tokens issued before this check existed carry
        // no `tv` claim at all; treat that as version 0 so they aren't
        // all invalidated the moment this ships.
        if ((decoded.tv || 0) !== (status.token_version || 0)) {
            return res.status(401).json({
                success: false,
                message: t(req.locale, "common.invalidToken")
            });
        }

        // Age of consent: every account, old or new, confirms it is 18+ before anything else.
        if (needsAgeVerification(status) && !isOpenWithoutAge(req.method, req.originalUrl)) {
            return res.status(403).json({
                success: false,
                code: status.age_restricted_at ? "AGE_RESTRICTED" : "AGE_VERIFICATION_REQUIRED",
                message: t(req.locale, status.age_restricted_at ? "errors.AGE_RESTRICTED" : "errors.AGE_VERIFICATION_REQUIRED")
            });
        }

        // The role is authoritative from the database row read above, not
        // from the JWT: a demotion/promotion takes effect on the very next
        // request instead of lasting until the token expires.
        req.user = status.role ? { ...decoded, role: status.role } : decoded;

        // Revenue & Product Enhancements roadmap - "active users" metric
        // (see admin.repository.js#getActiveUsersMetrics). Throttled to
        // roughly once per 5 minutes per user so this doesn't add a write
        // to every authenticated request, and fire-and-forget (not
        // awaited) so a slow/failed update never adds latency to the
        // response or fails the request it's piggybacking on.
        const staleThresholdMs = 5 * 60 * 1000;
        const lastActive = status.last_active_at ? new Date(status.last_active_at).getTime() : 0;
        if (Date.now() - lastActive > staleThresholdMs) {
            authRepository.touchLastActive(decoded.id).catch(() => {});
            // Stop the next few requests (still served the cached row) from
            // writing again within the same 5-minute window.
            accountStatusCache.markTouched(decoded.id);
        }

        // The account's saved language (see auth/login.service.js, which
        // bakes it into the token at login) is authoritative for a signed-in
        // user - unless the request explicitly asked for a different locale
        // via ?lang=, which locale.middleware already recorded.
        if (!req.localeExplicit && decoded.language) {
            req.locale = resolveLocale(decoded.language);
        }

        next();

    } catch (error) {
        return res.status(401).json({
            success: false,
            message: t(req.locale, "common.invalidToken")
        });
    }
};
