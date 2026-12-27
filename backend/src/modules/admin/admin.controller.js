const publicMessage = require("../../utils/publicMessage");
const adminService = require("./admin.service");
const fraudService = require("../fraud/fraud.service");
const auditRepository = require("../audit/audit.repository");
const { EVENT_TYPE_GROUPS } = require("../audit/audit.constants");
const refundService = require("../refund/refund.service");
const { wantsPaging } = require("../../utils/adminListQuery");

exports.listUsers = async (req, res) => {
    try {
        if (wantsPaging(req.query)) {
            const { items, meta } = await adminService.listUsersPaged(req.query);
            return res.json({ success: true, data: items, meta });
        }
        const users = await adminService.listUsers();

        return res.json({ success: true, data: users });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// Phase 5 (map showing users).
exports.getUserMap = async (req, res) => {
    try {
        const points = await adminService.getUserMap();

        return res.json({ success: true, data: points });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.listDeletedUsers = async (req, res) => {
    try {
        if (wantsPaging(req.query)) {
            const { items, meta } = await adminService.listDeletedUsersPaged(req.query);
            return res.json({ success: true, data: items, meta });
        }
        const users = await adminService.listDeletedUsers();

        return res.json({ success: true, data: users });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// Permanent Account Removal. Irreversible: erases the account's PII and
// deletes/scrubs its data per adminService.permanentlyDeleteUser's doc
// comment. Works directly on any account (active, suspended, or already
// self-deleted) as of Phase 1 of the Admin Account Control plan - only
// reachable by a super admin, see admin.routes.js. Mounted at both
// DELETE /admin/users/:id (direct, from the main Users list) and
// DELETE /admin/deleted-users/:id (from the Deleted Accounts review list).
exports.permanentlyDeleteUser = async (req, res) => {
    try {
        const { hardDeleted } = await adminService.permanentlyDeleteUser(req.params.id, req.user.id);

        return res.json({
            success: true,
            message: hardDeleted
                ? "Account fully removed"
                : "Account permanently anonymized (order/review/financial history retained)",
            data: { hardDeleted }
        });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// (Admin Account Control) - replaces the old deactivate/activate
// toggle. Suspending requires a reason (validated in admin.validator.js);
// admin.service.js#suspendUser records it along with the acting admin and
// a timestamp, and login.service.js/auth.middleware.js block the account
// immediately, showing it the full-screen suspended page.
exports.suspendUser = async (req, res) => {
    try {
        await adminService.suspendUser(req.params.id, req.body.reason, req.user.id);

        return res.json({ success: true, message: "User suspended" });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.unsuspendUser = async (req, res) => {
    try {
        await adminService.unsuspendUser(req.params.id, req.user.id);

        return res.json({ success: true, message: "User unsuspended" });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.listSellers = async (req, res) => {
    try {
        if (wantsPaging(req.query)) {
            const { items, meta } = await adminService.listSellersPaged(req.query);
            return res.json({ success: true, data: items, meta });
        }
        const sellers = await adminService.listSellers();

        return res.json({ success: true, data: sellers });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.listDeliveryAgents = async (req, res) => {
    try {
        if (wantsPaging(req.query)) {
            const { items, meta } = await adminService.listDeliveryAgentsPaged(req.query);
            return res.json({ success: true, data: items, meta });
        }
        const agents = await adminService.listDeliveryAgents();

        return res.json({ success: true, data: agents });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.verifySeller = async (req, res) => {
    try {
        await adminService.setSellerVerified(req.params.id, true);

        return res.json({ success: true, message: "Seller verified" });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.unverifySeller = async (req, res) => {
    try {
        await adminService.setSellerVerified(req.params.id, false);

        return res.json({ success: true, message: "Seller verification removed" });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.listProducts = async (req, res) => {
    try {
        const result = await adminService.listProducts(req.query);

        return res.json({ success: true, data: result.products, pagination: result.pagination });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.bulkProductStatus = async (req, res) => {
    try {
        const result = await adminService.bulkSetProductActive(req.body.ids, req.body.is_active);

        return res.json({
            success: true,
            message: req.body.is_active ? "Products activated" : "Products deactivated",
            data: result
        });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.deactivateProduct = async (req, res) => {
    try {
        await adminService.setProductActive(req.params.id, false);

        return res.json({ success: true, message: "Product deactivated" });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.activateProduct = async (req, res) => {
    try {
        await adminService.setProductActive(req.params.id, true);

        return res.json({ success: true, message: "Product activated" });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.listServices = async (req, res) => {
    try {
        const result = await adminService.listServices(req.query);

        return res.json({ success: true, data: result.services, pagination: result.pagination });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.bulkServiceStatus = async (req, res) => {
    try {
        const result = await adminService.bulkSetServiceActive(req.body.ids, req.body.is_active);

        return res.json({
            success: true,
            message: req.body.is_active ? "Services activated" : "Services deactivated",
            data: result
        });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.deactivateService = async (req, res) => {
    try {
        await adminService.setServiceActive(req.params.id, false);

        return res.json({ success: true, message: "Service deactivated" });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.activateService = async (req, res) => {
    try {
        await adminService.setServiceActive(req.params.id, true);

        return res.json({ success: true, message: "Service activated" });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.sponsorProduct = async (req, res) => {
    try {
        await adminService.setProductSponsored(req.params.id, true);

        return res.json({ success: true, message: "Product sponsored" });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.unsponsorProduct = async (req, res) => {
    try {
        await adminService.setProductSponsored(req.params.id, false);

        return res.json({ success: true, message: "Product unsponsored" });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.listOrders = async (req, res) => {
    try {
        if (wantsPaging(req.query)) {
            const { items, meta } = await adminService.listAllOrdersPaged(req.query);
            return res.json({ success: true, data: items, meta });
        }
        const orders = await adminService.listAllOrders(req.query);

        return res.json({ success: true, data: orders });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.getDispatchOverview = async (req, res) => {
    try {
        const overview = await adminService.getDispatchOverview();

        return res.json({ success: true, data: overview });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// Roadmap (Predictive Coverage Dashboard for Ops) - read-only,
// no request body/params beyond an optional ?windowDays= override.
exports.getCoverageHeatmap = async (req, res) => {
    try {
        const heatmap = await adminService.getCoverageHeatmap(req.query.windowDays);

        return res.json({ success: true, data: heatmap });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// Phase 2: follow-up list of sellers without a verified store pin.
exports.getSellersWithoutPin = async (req, res) => {
    try {
        const data = await adminService.getSellersWithoutVerifiedPin();
        return res.json({ success: true, data });
    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// (Admin Manual Override & Ops Visibility) - counterpart to the
// dispatch overview above: pushes one unmatched order onto one specific
// online agent instead of just watching the board wait on auto-matching.
exports.manualAssignDelivery = async (req, res) => {
    try {
        const { id } = req.params;
        const { agentId } = req.body;

        const result = await adminService.manualAssignDelivery(id, agentId, req.user.id);

        return res.json({ success: true, data: result });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.getDashboard = async (req, res) => {
    try {
        const stats = await adminService.getDashboard();

        return res.json({ success: true, data: stats });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.getAnalytics = async (req, res) => {
    try {
        const analytics = await adminService.getAnalytics();

        return res.json({ success: true, data: analytics });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// (Growth) - services counterpart of getAnalytics.
exports.getServicesAnalytics = async (req, res) => {
    try {
        const analytics = await adminService.getServicesAnalytics();

        return res.json({ success: true, data: analytics });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// (Analytics & Business Metrics) - GMV, take rate, repeat-buyer
// rate, and provider retention, blended across products + services.
exports.getBusinessMetrics = async (req, res) => {
    try {
        const metrics = await adminService.getBusinessMetrics();

        return res.json({ success: true, data: metrics });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// (Analytics & Business Metrics) - CSV download of the daily
// GMV series backing the business-metrics dashboard section.
// ?days= defaults to 90 and is clamped to a sane [1, 365] range so a
// stray query param can't trigger an unbounded scan.
exports.exportGmvCsv = async (req, res) => {
    try {
        const requestedDays = Number(req.query.days) || 90;
        const days = Math.min(365, Math.max(1, Math.trunc(requestedDays)));

        const csv = await adminService.exportGmvCsv(days);

        res.setHeader("Content-Type", "text/csv");
        res.setHeader("Content-Disposition", `attachment; filename="nexora-gmv-${days}d.csv"`);
        return res.status(200).send(csv);

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// (Advanced Analytics) - period comparison, platform-wide top
// customers, and the admin-only seller performance leaderboard.
// (Analytics Visualization) - optional ?start=&end= (ISO date
// strings) add a custom-range comparison alongside the fixed week/month
// ones. Both must be present and parse to valid dates with end after
// start, or the request is rejected outright rather than silently
// falling back to "no custom range" - a typo'd date shouldn't
// silently produce a dashboard that looks fine but is quietly ignoring
// what the admin asked for.
exports.getAdvancedAnalytics = async (req, res) => {
    try {
        const { start, end } = req.query;
        let customRange = null;
        if (start || end) {
            const startDate = new Date(start);
            const endDate = new Date(end);
            if (!start || !end || isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
                return res.status(400).json({ success: false, message: "start and end must both be valid dates" });
            }
            if (endDate <= startDate) {
                return res.status(400).json({ success: false, message: "end must be after start" });
            }
            customRange = { start: startDate, end: endDate };
        }

        const data = await adminService.getAdvancedAnalytics(customRange);

        return res.json({ success: true, data });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// ?type=customers for the top-customers CSV, anything else (default)
// exports the seller leaderboard.
exports.exportAdvancedAnalyticsCsv = async (req, res) => {
    try {
        const type = req.query.type === "customers" ? "customers" : "leaderboard";
        const csv = await adminService.exportAdvancedAnalyticsCsv(type);

        res.setHeader("Content-Type", "text/csv");
        res.setHeader("Content-Disposition", `attachment; filename="nexora-${type}.csv"`);
        return res.status(200).send(csv);

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// --- Platform settings ---

exports.getSettings = async (req, res) => {
    try {
        const [settings, aiUsage, aiQuality] = await Promise.all([
            adminService.getSettings(),
            adminService.getAiUsageSummary(),
            adminService.getAiQualitySummary()
        ]);

        return res.json({ success: true, data: { ...settings, aiUsage, aiQuality } });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.updateSettings = async (req, res) => {
    try {
        const settings = await adminService.updateSettings(req.body, req.user.id);

        return res.json({ success: true, message: "Settings updated", data: settings });

    } catch (error) {
        return res.status(error.status || 400).json({ success: false, message: publicMessage(res, error), code: error.code });
    }
};

exports.getSettingHistory = async (req, res) => {
    try {
        const data = await adminService.getSettingHistory(req.params.key);
        return res.json({ success: true, data });
    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.listSponsorshipCampaigns = async (req, res) => {
    try {
        const campaigns = await adminService.listSponsorshipCampaigns();

        return res.json({ success: true, data: campaigns });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.listFeaturedStoreCampaigns = async (req, res) => {
    try {
        const campaigns = await adminService.listFeaturedStoreCampaigns();

        return res.json({ success: true, data: campaigns });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// --- Seller withdrawal requests ---

exports.listWithdrawals = async (req, res) => {
    try {
        if (wantsPaging(req.query)) {
            const { items, meta } = await adminService.listWithdrawalsPaged(req.query);
            return res.json({ success: true, data: items, meta });
        }
        const withdrawals = await adminService.listWithdrawals();

        return res.json({ success: true, data: withdrawals });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.revealWithdrawalPayoutDetails = async (req, res) => {
    try {
        const data = await adminService.revealWithdrawalPayoutDetails(req.params.id, req.user.id, req);
        res.set("Cache-Control", "no-store");
        return res.json({ success: true, data });
    } catch (error) {
        return res.status(error.status || 400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.approveWithdrawal = async (req, res) => {
    try {
        const result = await adminService.approveWithdrawal(req.params.id, req.body.admin_note, req.user.id);

        return res.json({
            success: true,
            message: result.awaitingSecondApproval
                ? "First approval recorded - a second, different admin must approve this payout"
                : "Withdrawal approved",
            data: result
        });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.rejectWithdrawal = async (req, res) => {
    try {
        const result = await adminService.rejectWithdrawal(req.params.id, req.body.admin_note);

        return res.json({ success: true, message: "Withdrawal rejected and refunded", data: result });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.markWithdrawalPaid = async (req, res) => {
    try {
        const result = await adminService.markWithdrawalPaid(req.params.id, req.body.admin_note, req.body.payout_reference);

        return res.json({ success: true, message: "Withdrawal marked as paid", data: result });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// Negative seller balances (Phase 2)
exports.listNegativeBalanceSellers = async (req, res) => {
    try {
        const sellers = await adminService.listNegativeBalanceSellers();

        return res.json({ success: true, data: sellers });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// --- Escrow manual release  ---

exports.releaseOrderEscrow = async (req, res) => {
    try {
        const result = await adminService.releaseOrderEscrow(req.params.id);

        return res.json({ success: true, message: "Held earnings released for this order", data: result });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// Booking equivalent .
exports.releaseBookingEscrow = async (req, res) => {
    try {
        const result = await adminService.releaseBookingEscrow(req.params.id);

        return res.json({ success: true, message: "Held earnings released for this booking", data: result });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// Old seller document-verification review actions lived here
// (listPendingVerifications / getVerificationDocuments /
// approveVerification / rejectVerification) - removed; see
// accountVerification module for the centralized replacement.

// --- Admin management (super admin only) ---

exports.listAdmins = async (req, res) => {
    try {
        if (wantsPaging(req.query)) {
            const { items, meta } = await adminService.listAdminsPaged(req.query);
            return res.json({ success: true, data: items, meta });
        }
        const admins = await adminService.listAdmins();

        return res.json({ success: true, data: admins });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.createAdmin = async (req, res) => {
    try {
        const result = await adminService.addAdmin(req.body, req.user.id);

        return res.status(201).json({ success: true, message: "Admin account created", data: result });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.updateAdminPermissions = async (req, res) => {
    try {
        await adminService.updateAdminPermissions(req.params.id, req.body.admin_level, req.user.id);

        return res.json({ success: true, message: "Admin permissions updated" });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.removeAdmin = async (req, res) => {
    try {
        await adminService.removeAdmin(req.params.id, req.user.id);

        return res.json({ success: true, message: "Admin access removed" });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.listFraudFlags = async (req, res) => {
    try {
        if (wantsPaging(req.query)) {
            const { items, meta } = await fraudService.listOpenFlagsPaged(req.query);
            return res.json({ success: true, data: items, meta });
        }
        const flags = await fraudService.listOpenFlags();

        return res.json({ success: true, data: flags });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// (Admin Tools) - anomaly-detection dashboard: trend/breakdown
// data over fraud_flags plus the simple statistical spike checks
// computed in fraud.service.js#getDashboardStats. Read-only, separate
// from the open-queue endpoint above.
exports.getFraudDashboard = async (req, res) => {
    try {
        const data = await fraudService.getDashboardStats();

        return res.json({ success: true, data });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// ---- Refunds (Refund Automation) -----------------------------
// Automatic refunds are triggered by dispute.service.js when a dispute
// is resolved in the buyer's favor; these endpoints are for triage of
// ones that need attention ('failed' / 'manual_required') and for
// manually retrying a failed automatic attempt.

exports.listRefunds = async (req, res) => {
    try {
        const { status, limit } = req.query;

        // No status filter -> default to only what needs an admin's
        // attention, since 'completed'/'pending' don't need triage.
        const statusFilter = status
            ? String(status).split(",")
            : ["failed", "manual_required", "processing"];

        const refunds = await refundService.listRefunds({
            status: statusFilter,
            limit: limit ? Number(limit) : undefined
        });

        return res.json({ success: true, data: refunds });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.getRefund = async (req, res) => {
    try {
        const refund = await refundService.getRefund(req.params.id);
        if (!refund) {
            return res.status(404).json({ success: false, message: "Refund not found" });
        }
        return res.json({ success: true, data: refund });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.retryRefund = async (req, res) => {
    try {
        const result = await refundService.retryRefund(req.params.id, req.user.id);
        return res.json({ success: true, data: result });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// Read-only view over audit_logs (SRS 3.10) - lets an admin check recent
// logins, failed logins, registrations, orders, and payments for
// troubleshooting/security review without needing direct DB access.
// Optional ?event_type= / ?user_id= / ?limit= query filters.
// Phase 5 - Audit Logs. `event_type` accepts either one specific event
// type (e.g. "account_suspended") or one of the grouped `category` names
// from audit.constants.js (e.g. "admin" for every admin-management event
// at once) - category takes precedence if both are somehow sent.
// `admin_actions_only=true` narrows to events whose actor is an
// admin/super_admin (suspensions, unsuspensions, deletions, permission
// changes, and admin logins), matching the Phase 5 requirement to be
// able to see admin logins/actions specifically. `q` is free text over
// the description, the actor's name/email, and the metadata JSON (so a
// target user id or a suspension reason both match).
exports.listAuditLogs = async (req, res) => {
    try {
        const { category, event_type, user_id, date_from, date_to, q, admin_actions_only, page, page_size } = req.query;

        let eventTypes;
        if (category && EVENT_TYPE_GROUPS[category]) {
            eventTypes = EVENT_TYPE_GROUPS[category];
        } else if (event_type) {
            eventTypes = [event_type];
        }

        const result = await auditRepository.search({
            eventTypes,
            userId: user_id ? Number(user_id) : undefined,
            dateFrom: date_from || undefined,
            dateTo: date_to || undefined,
            q,
            adminActorsOnly: admin_actions_only === "true",
            page: page ? Number(page) : undefined,
            pageSize: page_size ? Number(page_size) : undefined
        });

        return res.json({
            success: true,
            data: result.rows,
            meta: { total: result.total, page: result.page, totalPages: result.totalPages }
        });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.resolveFraudFlag = async (req, res) => {
    try {
        await fraudService.resolveFlag(req.params.id, req.body.status, req.user.id);

        return res.json({ success: true, message: "Flag updated." });

    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};

// --- Phase 8: withdrawal decision context and queue badges ---

exports.getWithdrawalContext = async (req, res) => {
    try {
        const data = await adminService.getWithdrawalContext(req.params.id);
        return res.json({ success: true, data });
    } catch (error) {
        return res.status(error.status || 400).json({ success: false, message: publicMessage(res, error) });
    }
};

exports.getQueueCounts = async (req, res) => {
    try {
        const data = await adminService.getQueueCounts();
        return res.json({ success: true, data });
    } catch (error) {
        return res.status(400).json({ success: false, message: publicMessage(res, error) });
    }
};
