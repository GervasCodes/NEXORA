const { passwordRule } = require("../../utils/passwordPolicy");
const { param, body } = require("express-validator");
const { isValidDateString } = require("../../utils/holidayTheme");

exports.userIdValidation = [
    param("id").isInt({ gt: 0 }).withMessage("Invalid user")
];

exports.suspendUserValidation = [
    param("id").isInt({ gt: 0 }).withMessage("Invalid user"),
    body("reason")
        .trim()
        .notEmpty().withMessage("A suspension reason is required")
        .isLength({ max: 500 }).withMessage("Suspension reason must be 500 characters or fewer")
];

exports.productIdValidation = [
    param("id").isInt({ gt: 0 }).withMessage("Invalid product")
];

exports.serviceIdValidation = [
    param("id").isInt({ gt: 0 }).withMessage("Invalid service")
];

exports.bulkProductStatusValidation = [
    body("ids").isArray({ min: 1 }).withMessage("At least one product must be selected"),
    body("ids.*").isInt({ gt: 0 }).withMessage("Invalid product id"),
    body("is_active").isBoolean().withMessage("is_active must be true or false").toBoolean()
];

exports.bulkServiceStatusValidation = [
    body("ids").isArray({ min: 1 }).withMessage("At least one service must be selected"),
    body("ids.*").isInt({ gt: 0 }).withMessage("Invalid service id"),
    body("is_active").isBoolean().withMessage("is_active must be true or false").toBoolean()
];

exports.withdrawalIdValidation = [
    param("id").isInt({ gt: 0 }).withMessage("Invalid withdrawal request")
];

exports.orderIdValidation = [
    param("id").isInt({ gt: 0 }).withMessage("Invalid order")
];

// (Admin Manual Override & Ops Visibility)
exports.manualAssignDeliveryValidation = [
    param("id").isInt({ gt: 0 }).withMessage("Invalid order"),
    body("agentId").isInt({ gt: 0 }).withMessage("Invalid agent")
];

exports.bookingIdValidation = [
    param("id").isInt({ gt: 0 }).withMessage("Invalid booking")
];

exports.updateSettingsValidation = [
    body("commission_rate")
        .optional()
        .isFloat({ min: 0, max: 100 })
        .withMessage("Commission rate must be between 0 and 100"),

    body("confirm_commission_change").optional().isBoolean(),
    body("confirm_large_exchange_rate_change").optional().isBoolean(),
    body("expected_updated_at").optional().isISO8601(),
    body("approved_document_retention_days")
        .optional()
        .isInt({ min: 0, max: 3650 })
        .withMessage("Retention must be 0 (keep) or a number of days up to 3650"),

    body("username_blocklist")
        .optional()
        .isString()
        .isLength({ max: 1000 })
        .withMessage("Username blocklist must be text of at most 1000 characters"),

    body("holiday_theme_enabled")
        .optional()
        .isBoolean()
        .withMessage("Holiday theme on/off must be true or false"),

    body("holiday_celebration_enabled")
        .optional()
        .isBoolean()
        .withMessage("New Year celebration on/off must be true or false"),

    body("holiday_theme_mode")
        .optional()
        .isIn(["auto", "christmas", "newyear"])
        .withMessage("Holiday theme mode must be auto, christmas or newyear"),

    // Blank clears the date (open-ended side of the range).
    body(["holiday_theme_start_date", "holiday_theme_end_date"])
        .optional({ values: "falsy" })
        .custom((value) => {
            if (!isValidDateString(value)) throw new Error("Holiday theme dates must be real dates in the form YYYY-MM-DD");
            return true;
        }),

    body("rider_delivery_fee")
        .optional()
        .isFloat({ min: 0 })
        .withMessage("Rider delivery fee must be a positive amount"),

    body("usd_exchange_rate")
        .optional()
        .isFloat({ min: 1 })
        .withMessage("Exchange rate must be a positive number (TZS per 1 USD)"),

    body("delivery_distance_bands")
        .optional()
        .custom((value) => {
            if (!value || !Array.isArray(value.bands) || value.bands.length === 0) {
                throw new Error("At least one distance band is required");
            }
            for (const band of value.bands) {
                if (typeof band.up_to_km !== "number" || band.up_to_km <= 0) {
                    throw new Error("Each band's distance (km) must be a positive number");
                }
                if (typeof band.fee !== "number" || band.fee < 0) {
                    throw new Error("Each band's fee must be zero or a positive number");
                }
            }
            if (value.per_km_beyond !== undefined && (typeof value.per_km_beyond !== "number" || value.per_km_beyond < 0)) {
                throw new Error("The per-km overage rate must be zero or a positive number");
            }
            return true;
        }),

    body("sponsorship_daily_rate")
        .optional()
        .isFloat({ min: 0 })
        .withMessage("Sponsorship daily rate must be a positive amount"),

    body("featured_store_daily_rate")
        .optional()
        .isFloat({ min: 0 })
        .withMessage("Featured store daily rate must be a positive amount"),

    // Unused until Phase 9D's release job reads settingsService.getEscrowHoldDays() -
    // validated here now so the admin settings endpoint accepts it as soon
    // as it's editable, same as every other setting above.
    body("escrow_hold_days")
        .optional()
        .isInt({ min: 0, max: 60 })
        .withMessage("Escrow hold period must be a whole number of days from 0 to 60"),

    // (Durable Dispatch Foundation) - see settingsService.getDeliveryOfferRadiusStepsKm.
    body("delivery_offer_radius_steps_km")
        .optional()
        .isArray({ min: 1 }).withMessage("At least one radius step is required")
        .custom((value) => {
            if (!value.every((km) => typeof km === "number" && km > 0)) {
                throw new Error("Each radius step must be a positive number of km");
            }
            return true;
        }),

    body("delivery_offer_timeout_ms")
        .optional()
        .isInt({ min: 1000 })
        .withMessage("Offer timeout must be at least 1000ms"),

    body("delivery_location_max_age_seconds")
        .optional()
        .isInt({ min: 10, max: 3600 })
        .withMessage("Agent location freshness must be between 10 and 3600 seconds"),

    body("delivery_offer_cooldown_seconds")
        .optional()
        .isInt({ min: 30, max: 86400 })
        .withMessage("Re-offer cooldown must be between 30 and 86400 seconds"),

    // Nexora Assistant (admin controls) -
    // see settingsService.getAiSettings/ai.service.js#checkSpendGuard.
    body("ai_enabled")
        .optional()
        .isBoolean().withMessage("ai_enabled must be true or false"),

    body("ai_daily_token_cap_per_user")
        .optional()
        .isInt({ min: 0 }).withMessage("Daily per-user token cap must be zero or a positive whole number"),

    body("ai_monthly_token_cap_per_user")
        .optional()
        .isInt({ min: 0 }).withMessage("Monthly per-user token cap must be zero or a positive whole number"),

    body("ai_daily_token_cap_global")
        .optional()
        .isInt({ min: 0 }).withMessage("Daily global token cap must be zero or a positive whole number"),

    body("ai_monthly_token_cap_global")
        .optional()
        .isInt({ min: 0 }).withMessage("Monthly global token cap must be zero or a positive whole number")
];

exports.createAdminValidation = [
    body("first_name").notEmpty().withMessage("First name is required"),
    body("last_name").notEmpty().withMessage("Last name is required"),
    body("email").isEmail().withMessage("Valid email is required"),
    body("phone").notEmpty().withMessage("Phone is required"),
    body("password").custom(passwordRule),
    body("admin_level")
        .optional()
        .isIn(["admin", "super_admin"])
        .withMessage("Invalid admin level")
];

exports.updateAdminPermissionsValidation = [
    param("id").isInt({ gt: 0 }).withMessage("Invalid admin"),
    body("admin_level")
        .isIn(["admin", "super_admin"])
        .withMessage("Invalid admin level")
];
