const db = require("../../config/db");
const { TRIAL_DAYS } = require("../subscription/trial.constants");

exports.findByEmail = async (email) => {
    const [rows] = await db.query(
        "SELECT * FROM users WHERE email = ?",
        [email]
    );
    return rows[0];
};

exports.findById = async (id) => {
    const [rows] = await db.query(
        "SELECT * FROM users WHERE id = ?",
        [id]
    );
    return rows[0];
};

exports.findByGoogleSub = async (googleSub) => {
    const [rows] = await db.query(
        "SELECT * FROM users WHERE google_sub = ?",
        [googleSub]
    );
    return rows[0];
};

// Links a Google account to an existing user. Guarded on google_sub IS NULL so
// an account already linked to some Google id can never be silently re-pointed.
exports.linkGoogleSub = async (userId, googleSub) => {
    const [result] = await db.query(
        "UPDATE users SET google_sub = ? WHERE id = ? AND google_sub IS NULL",
        [googleSub, userId]
    );
    return result.affectedRows > 0;
};

exports.findByPhone = async (phone) => {
    const [rows] = await db.query(
        "SELECT * FROM users WHERE phone = ?",
        [phone]
    );
    return rows[0];
};

// Deliberately narrow (columns needed for a primary-key lookup) -
// auth.middleware.js calls this on every authenticated request, so it
// needs to stay cheap. Exists so a deleted or suspended account's
// already-issued, still-unexpired token (7 days - see
// utils/generateToken.js) stops working immediately, the same way
// requireApprovedSeller.middleware.js never trusts the JWT for
// verification status either. suspended_at/suspension_reason let the
// middleware tell a suspension apart from other causes of is_active =
// FALSE and surface the reason on the full-screen suspended page.
exports.findAccountStatusById = async (id) => {
    const [rows] = await db.query(
        "SELECT role, is_active, deleted_at, suspended_at, suspension_reason, token_version, last_active_at, age_verified_at, age_restricted_at FROM users WHERE id = ?",
        [id]
    );
    return rows[0];
};

// Age verification (migration 167). The first answer wins: neither statement can overwrite
// an account that was already verified or restricted.
exports.saveAgeVerification = async (id, dateOfBirth) => {
    const [result] = await db.query(
        "UPDATE users SET date_of_birth = ?, age_verified_at = NOW() WHERE id = ? AND age_verified_at IS NULL AND age_restricted_at IS NULL",
        [dateOfBirth, id]
    );
    return result.affectedRows > 0;
};

exports.restrictForAge = async (id) => {
    await db.query("UPDATE users SET age_restricted_at = NOW() WHERE id = ? AND age_verified_at IS NULL", [id]);
};

// Revenue & Product Enhancements roadmap - "active users" metric.
// auth.middleware.js calls this (fire-and-forget, throttled) so
// last_active_at reflects real authenticated activity without adding a
// write to every single request. Deliberately swallows nothing here -
// the caller decides whether a failure should be logged; this is just
// the query.
exports.touchLastActive = async (id) => {
    await db.query("UPDATE users SET last_active_at = NOW() WHERE id = ?", [id]);
};

// Every function below takes an optional `conn` (a checked-out
// transaction connection from db.getConnection()). Pass one when the
// call needs to be part of an all-or-nothing transaction (registration);
// omit it to just use the shared pool like any other one-off query.
const runner = (conn) => conn || db;

// ---- Per-account login lockout (migration 117) -------------------------
// Persistence for loginLockout.service.js - the policy itself (thresholds,
// backoff tiers) lives there, these are just the reads/writes.

// Locks the row for the duration of the caller's transaction so two
// concurrent failed attempts can't both read "4" and both write "5".
exports.findLoginLockStateForUpdate = async (userId, conn) => {
    const [rows] = await runner(conn).query(
        `SELECT failed_login_attempts, last_failed_login_at, login_locked_until
        FROM users WHERE id = ? FOR UPDATE`,
        [userId]
    );
    return rows[0];
};

exports.saveLoginLockState = async (userId, { failedAttempts, lastFailedAt, lockedUntil }, conn) => {
    await runner(conn).query(
        `UPDATE users
        SET failed_login_attempts = ?, last_failed_login_at = ?, login_locked_until = ?
        WHERE id = ?`,
        [failedAttempts, lastFailedAt, lockedUntil, userId]
    );
};

exports.clearLoginLockState = async (userId) => {
    await db.query(
        `UPDATE users
        SET failed_login_attempts = 0, last_failed_login_at = NULL, login_locked_until = NULL
        WHERE id = ?`,
        [userId]
    );
};

exports.createUser = async (user, conn) => {
    const {
        first_name,
        last_name,
        email,
        phone,
        password,
        role,
        vehicle_type,
        vehicle_plate_number,
        terms_version,
        seller_mode,
        username,
        google_sub,
        auth_provider
    } = user;

    // Seller/delivery_agent accounts start life needing verification;
    // every other role (buyer, admin) never needs it, so the gate is
    // simply never checked for them (see requireApprovedSeller /
    // requireApprovedDeliveryAgent middleware).
    // Business-tools-only sellers (migration 146) skip marketplace verification.
    const toolsOnly = role === "seller" && seller_mode === "business_tools";
    const needsVerification = (role === "seller" && !toolsOnly) || role === "delivery_agent";
    // One free trial per account, started automatically at registration
    // (marketplace AND business-tools sellers). Only sellers get one.
    // Computed in SQL so it uses the same clock as every trial check.
    // TRIAL_DAYS is a code constant, never user input.
    const trialStartSql = role === "seller" ? "NOW()" : "NULL";
    const trialEndSql = role === "seller" ? `NOW() + INTERVAL ${Number(TRIAL_DAYS)} DAY` : "NULL";

    // vehicle_type/vehicle_plate_number (migration 032) only ever arrive
    // for delivery_agent registrations - auth.validator.js requires both
    // when role === "delivery_agent" and every other role never sends
    // them, so they're simply NULL for buyer/seller/admin rows.
    //
    // terms_accepted_at is set to "now" here rather than trusted from the
    // client - auth.validator.js/auth.service.js have already confirmed
    // terms_accepted === true by the time this runs, so "now" IS the
    // moment of acceptance.
    const [result] = await runner(conn).query(
        `INSERT INTO users
        (first_name,last_name,email,phone,password,role,account_verification_status,account_verification_submitted_at,vehicle_type,vehicle_plate_number,terms_accepted_at,terms_version,seller_mode,username,google_sub,auth_provider,date_of_birth,age_verified_at,trial_started_at,trial_ends_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,${trialStartSql},${trialEndSql})`,
        [
            first_name,
            last_name,
            email,
            phone,
            password,
            role,
            needsVerification ? "pending" : "not_required",
            needsVerification ? new Date() : null,
            role === "delivery_agent" ? vehicle_type : null,
            role === "delivery_agent" ? (vehicle_plate_number || null) : null,
            new Date(),
            terms_version || null,
            toolsOnly ? "business_tools" : "marketplace",
            username,
            google_sub || null,
            auth_provider || "password",
            user.date_of_birth || null,
            user.date_of_birth ? new Date() : null
        ]
    );

    return result.insertId;
};

// `stored` is the { publicId, resourceType, format } of a private
// (authenticated) Cloudinary upload - no public URL is kept.
exports.insertVerificationDocument = async (userId, documentType, stored, conn) => {
    await runner(conn).query(
        `INSERT INTO account_verification_documents
            (user_id, document_type, file_public_id, file_resource_type, file_format, file_storage)
        VALUES (?, ?, ?, ?, ?, 'authenticated')`,
        [userId, documentType, stored.publicId, stored.resourceType, stored.format]
    );
};

exports.insertVerificationHistory = async (userId, action, reason, actorAdminId, conn) => {
    await runner(conn).query(
        "INSERT INTO account_verification_history (user_id, action, reason, actor_admin_id) VALUES (?, ?, ?, ?)",
        [userId, action, reason || null, actorAdminId || null]
    );
};
