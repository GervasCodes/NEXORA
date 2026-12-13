import { useEffect, useState } from "react";
import api, { extractErrorMessage } from "../../api/client";
import PageLoader from "../../components/PageLoader";
import Button from "../../components/ui/Button";
import PageMeta from "../../components/PageMeta";
import ConfirmDialog from "../../components/ConfirmDialog";
import { formatDate } from "../../utils/format";
import HolidayThemeSettings from "../../components/admin/HolidayThemeSettings";

// Human-readable labels for ai.service.js's internal `feature` tags -
// see aiQuality (GET /admin/settings, ai.service.js#getQualityOverview).
// A feature missing from this map (e.g. a newly added one) still
// renders fine, just under its raw tag.
const AI_FEATURE_LABELS = {
    chat: "Nexora Assistant chat",
    search: "Smart search",
    recommend: "Recommendation \"why\" phrasing",
    order_status: "Order status explainer",
    product_explain: "Product page explainer",
    booking_explain: "Booking status explainer",
    listing_draft: "Listing description drafts",
    marketing_copy: "Marketing copy drafts",
    analytics_summary: "Seller analytics summary",
    seller_demand_forecast: "Seller demand forecast",
    availability_suggestion: "Availability suggestion",
    delivery_route: "Delivery route summary",
    admin_dispute_summary: "Dispute triage summary",
    admin_dispute_suggest_resolution: "Dispute resolution suggestion",
    admin_fraud_explain: "Fraud queue explainer",
    admin_forecast_explain: "Revenue forecast explainer",
    admin_personalization_explain: "Personalization health explainer"
};

export default function AdminSettings() {
    const [settings, setSettings] = useState(null);
    const [loading, setLoading] = useState(true);
    const [commissionRate, setCommissionRate] = useState("");
    const [riderFee, setRiderFee] = useState("");
    const [usdRate, setUsdRate] = useState("");
    const [retentionDays, setRetentionDays] = useState("0");
    const [maxQtyPerLine, setMaxQtyPerLine] = useState("500");
    const [maxCartLines, setMaxCartLines] = useState("100");
    const [usernameBlocklist, setUsernameBlocklist] = useState("");
    const [sponsorshipRate, setSponsorshipRate] = useState("");
    const [featuredStoreRate, setFeaturedStoreRate] = useState("");
    const [bands, setBands] = useState([]);
    const [perKmBeyond, setPerKmBeyond] = useState("");
    const [aiEnabled, setAiEnabled] = useState(false);
    const [aiDailyCapUser, setAiDailyCapUser] = useState("");
    const [aiMonthlyCapUser, setAiMonthlyCapUser] = useState("");
    const [aiDailyCapGlobal, setAiDailyCapGlobal] = useState("");
    const [aiMonthlyCapGlobal, setAiMonthlyCapGlobal] = useState("");
    const [holidayEnabled, setHolidayEnabled] = useState(false);
    const [holidayMode, setHolidayMode] = useState("auto");
    const [holidayStart, setHolidayStart] = useState("");
    const [holidayEnd, setHolidayEnd] = useState("");
    const [celebrationEnabled, setCelebrationEnabled] = useState(true);
    const [aiUsage, setAiUsage] = useState(null);
    const [aiQuality, setAiQuality] = useState([]);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [saved, setSaved] = useState(false);
    // { kind: "commission" | "fx", message } while a confirmation is open
    const [confirm, setConfirm] = useState(null);
    const [history, setHistory] = useState(null); // { key, rows }

    useEffect(() => {
        api.get("/admin/settings")
            .then(({ data }) => {
                setSettings(data.data);
                setCommissionRate(data.data.commission_rate);
                setRiderFee(data.data.rider_delivery_fee);
                setUsdRate(data.data.usd_exchange_rate);
                setRetentionDays(String(data.data.approved_document_retention_days ?? "0"));
                setMaxQtyPerLine(String(data.data.max_quantity_per_cart_line ?? "500"));
                setMaxCartLines(String(data.data.max_cart_line_items ?? "100"));
                setUsernameBlocklist(String(data.data.username_blocklist ?? ""));
                setSponsorshipRate(data.data.sponsorship_daily_rate);
                setFeaturedStoreRate(data.data.featured_store_daily_rate);
                setAiEnabled(data.data.ai_enabled === "true" || data.data.ai_enabled === true);
                setAiDailyCapUser(data.data.ai_daily_token_cap_per_user);
                setAiMonthlyCapUser(data.data.ai_monthly_token_cap_per_user);
                setAiDailyCapGlobal(data.data.ai_daily_token_cap_global);
                setAiMonthlyCapGlobal(data.data.ai_monthly_token_cap_global);
                setHolidayEnabled(data.data.holiday_theme_enabled === "true" || data.data.holiday_theme_enabled === true);
                setHolidayMode(data.data.holiday_theme_mode || "auto");
                setHolidayStart(data.data.holiday_theme_start_date || "");
                setHolidayEnd(data.data.holiday_theme_end_date || "");
                setCelebrationEnabled(!(data.data.holiday_celebration_enabled === "false" || data.data.holiday_celebration_enabled === false));
                setAiUsage(data.data.aiUsage || null);
                setAiQuality(data.data.aiQuality || []);

                const parsed = typeof data.data.delivery_distance_bands === "string"
                    ? JSON.parse(data.data.delivery_distance_bands)
                    : data.data.delivery_distance_bands;
                setBands(parsed?.bands?.length ? parsed.bands : [{ up_to_km: 3, fee: 2000 }]);
                setPerKmBeyond(parsed?.per_km_beyond ?? 0);
            })
            .catch(() => setError("Couldn't load settings."))
            .finally(() => setLoading(false));
    }, []);

    const updateBand = (index, field, value) => {
        setBands(bands.map((band, i) => (i === index ? { ...band, [field]: value } : band)));
    };

    const addBand = () => {
        const last = bands[bands.length - 1];
        setBands([...bands, { up_to_km: (last?.up_to_km ?? 0) + 5, fee: (last?.fee ?? 0) + 2000 }]);
    };

    const removeBand = (index) => {
        if (bands.length <= 1) return; // at least one band required
        setBands(bands.filter((_, i) => i !== index));
    };

    const lastChanged = (key) => {
        const meta = settings?.setting_meta?.[key];
        return meta ? `Last changed ${formatDate(meta.changed_at)}${meta.changed_by ? ` by ${meta.changed_by}` : ""}` : null;
    };

    const openHistory = async (key) => {
        try {
            const { data } = await api.get(`/admin/settings/${key}/history`);
            setHistory({ key, rows: data.data });
        } catch (err) {
            setError(extractErrorMessage(err));
        }
    };

    // Step 1: a commission change is confirmed (current -> new) before it is
    // sent. A large exchange-rate move is confirmed after the server says so.
    const save = (e) => {
        e.preventDefault();
        if (Number(commissionRate) !== Number(settings.commission_rate)) {
            setConfirm({
                kind: "commission",
                message: `Commission changes from ${settings.commission_rate}% to ${Number(commissionRate)}%. It applies to new sales from now on.`
            });
            return;
        }
        submit({});
    };

    const submit = async (extra) => {
        setConfirm(null);
        setSaving(true);
        setError("");
        setSaved(false);

        try {
            await api.put("/admin/settings", {
                ...extra,
                expected_updated_at: settings.settings_loaded_at,
                commission_rate: Number(commissionRate),
                rider_delivery_fee: Number(riderFee),
                usd_exchange_rate: Number(usdRate),
                approved_document_retention_days: Number(retentionDays),
                max_quantity_per_cart_line: Number(maxQtyPerLine),
                max_cart_line_items: Number(maxCartLines),
                username_blocklist: usernameBlocklist,
                sponsorship_daily_rate: Number(sponsorshipRate),
                featured_store_daily_rate: Number(featuredStoreRate),
                ai_enabled: aiEnabled,
                holiday_theme_enabled: holidayEnabled,
                holiday_theme_mode: holidayMode,
                holiday_theme_start_date: holidayStart,
                holiday_theme_end_date: holidayEnd,
                holiday_celebration_enabled: celebrationEnabled,
                ai_daily_token_cap_per_user: Number(aiDailyCapUser),
                ai_monthly_token_cap_per_user: Number(aiMonthlyCapUser),
                ai_daily_token_cap_global: Number(aiDailyCapGlobal),
                ai_monthly_token_cap_global: Number(aiMonthlyCapGlobal),
                delivery_distance_bands: {
                    bands: bands
                        .map((b) => ({ up_to_km: Number(b.up_to_km), fee: Number(b.fee) }))
                        .sort((a, b) => a.up_to_km - b.up_to_km),
                    per_km_beyond: Number(perKmBeyond)
                }
            });
            const { data: fresh } = await api.get("/admin/settings");
            setSettings(fresh.data);
            setSaved(true);
        } catch (err) {
            const body = err.response?.data;
            if (body?.code === "CONFIRMATION_REQUIRED") {
                // e.g. an exchange-rate move beyond the allowed band; `extra`
                // keeps any confirmation already given (commission).
                setConfirm({ kind: "fx", message: body.message, extra });
            } else {
                setError(extractErrorMessage(err));
            }
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <PageLoader />;
    if (!settings) return <p role="alert" className="text-coral text-sm">{error}</p>;

    return (
        <div>
            <PageMeta title="Platform Settings" noIndex />
            <h1 className="font-display text-2xl mb-1">Platform settings</h1>
            <p className="text-ash text-sm mb-8">
                Changes only apply going forward - past orders and deliveries keep whatever rate was in effect at the time.
            </p>

            <ConfirmDialog
                open={!!confirm}
                title={confirm?.kind === "commission" ? "Change the platform commission?" : "Large exchange-rate change"}
                description={confirm?.message}
                confirmLabel="Yes, save"
                danger
                onConfirm={() => {
                    if (confirm.kind === "commission") submit({ confirm_commission_change: true });
                    else submit({ ...(confirm.extra || {}), confirm_large_exchange_rate_change: true });
                }}
                onCancel={() => setConfirm(null)}
            />

            {history && (
                <div className="border border-line rounded-lg p-4 max-w-lg mb-4 text-sm">
                    <div className="flex justify-between mb-2">
                        <p className="font-medium">History: {history.key}</p>
                        <button type="button" className="text-ash text-xs" onClick={() => setHistory(null)}>Close</button>
                    </div>
                    {history.rows.length === 0 ? <p className="text-ash">No changes recorded yet.</p> : (
                        <ul className="space-y-1">
                            {history.rows.map((r) => (
                                <li key={r.id} className="text-xs">
                                    {formatDate(r.changed_at)}: {r.old_value ?? "—"} → {r.new_value ?? "—"}
                                    {r.first_name ? ` (${r.first_name} ${r.last_name || ""})` : ""}
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            )}

            <form onSubmit={save} className="border border-line rounded-lg p-4 sm:p-6 max-w-lg space-y-5">
                {error && <p role="alert" className="text-coral text-sm">{error}</p>}
                {saved && <p className="text-teal text-sm">Settings saved.</p>}

                <div>
                    <label htmlFor="commissionRate" className="text-xs text-ash block mb-1">Platform commission (%)</label>
                    {settings.commission_rate_max && (
                        <p className="text-xs text-ash mb-1">Maximum allowed: {settings.commission_rate_max}%{lastChanged("commission_rate") ? ` · ${lastChanged("commission_rate")}` : ""} · <button type="button" className="text-teal hover:underline" onClick={() => openHistory("commission_rate")}>History</button></p>
                    )}
                    <input
                        id="commissionRate"
                        type="number"
                        min="0"
                        max="100"
                        step="0.1"
                        required
                        value={commissionRate}
                        onChange={(e) => setCommissionRate(e.target.value)}
                        className="w-full border border-line rounded-md px-3 py-2 text-sm focus-ring"
                    />
                    <p className="text-xs text-ash mt-1">Cut of each sale's subtotal that NEXORA keeps before crediting a seller's wallet.</p>
                </div>

                <div>
                    <label htmlFor="riderFee" className="text-xs text-ash block mb-1">Fallback rider delivery fee (TZS)</label>
                    <input
                        id="riderFee"
                        type="number"
                        min="0"
                        step="50"
                        required
                        value={riderFee}
                        onChange={(e) => setRiderFee(e.target.value)}
                        className="w-full border border-line rounded-md px-3 py-2 text-sm focus-ring"
                    />
                    <p className="text-xs text-ash mt-1">
                        Used when distance-based pricing below can't be calculated - the seller has no pickup pin set,
                        or the order has no delivery pin. Otherwise the distance bands below decide the fee.
                    </p>
                </div>

                <div>
                    <p className="text-xs text-ash block mb-2">Distance-based delivery pricing (Tanzania)</p>
                    <div className="space-y-3">
                        {bands.map((band, i) => (
                            <div key={i} className="flex flex-wrap items-center gap-2">
                                <span className="text-xs text-ash whitespace-nowrap">Up to</span>
                                <input
                                    type="number"
                                    min="0.1"
                                    // Phase 0: step counts from `min`, so step="0.5" with min="0.1" only
                                    // accepted 0.1, 0.6, 1.1 ... and rejected the usual 3 km / 5 km bands,
                                    // which made the browser block "Save settings" for the whole page.
                                    step="0.1"
                                    required
                                    value={band.up_to_km}
                                    onChange={(e) => updateBand(i, "up_to_km", e.target.value)}
                                    className="w-20 border border-line rounded-md px-2 py-1.5 text-sm"
                                />
                                <span className="text-xs text-ash whitespace-nowrap">km →</span>
                                <input
                                    type="number"
                                    min="0"
                                    step="100"
                                    required
                                    value={band.fee}
                                    onChange={(e) => updateBand(i, "fee", e.target.value)}
                                    className="w-28 sm:flex-1 border border-line rounded-md px-2 py-1.5 text-sm"
                                />
                                <span className="text-xs text-ash whitespace-nowrap">TZS</span>
                                <button
                                    type="button"
                                    onClick={() => removeBand(i)}
                                    disabled={bands.length <= 1}
                                    className="text-xs text-coral hover:underline disabled:opacity-40 disabled:no-underline px-1 ml-auto sm:ml-0"
                                >
                                    Remove
                                </button>
                            </div>
                        ))}
                    </div>
                    <button
                        type="button"
                        onClick={addBand}
                        className="text-xs text-teal hover:underline mt-2"
                    >
                        + Add band
                    </button>

                    <div className="mt-3">
                        <label htmlFor="perKmBeyond" className="text-xs text-ash block mb-1">Rate beyond the last band (TZS per km)</label>
                        <input
                        id="perKmBeyond"
                            type="number"
                            min="0"
                            step="10"
                            required
                            value={perKmBeyond}
                            onChange={(e) => setPerKmBeyond(e.target.value)}
                            className="w-full border border-line rounded-md px-3 py-2 text-sm focus-ring"
                        />
                    </div>

                    <p className="text-xs text-ash mt-2">
                        A delivery is priced by the first band its distance fits under (seller's pickup
                        pin to the buyer's delivery pin). Past the last band, each extra km adds the rate above.
                    </p>
                </div>

                <div>
                    <label htmlFor="usdRate" className="text-xs text-ash block mb-1">USD exchange rate (TZS per $1)</label>
                    <p className="text-xs text-ash mb-1">Moves of more than {settings.usd_exchange_rate_max_change_percent}% ask for a second confirmation{lastChanged("usd_exchange_rate") ? ` · ${lastChanged("usd_exchange_rate")}` : ""} · <button type="button" className="text-teal hover:underline" onClick={() => openHistory("usd_exchange_rate")}>History</button></p>
                    <input
                        id="usdRate"
                        type="number"
                        min="1"
                        step="1"
                        required
                        value={usdRate}
                        onChange={(e) => setUsdRate(e.target.value)}
                        className="w-full border border-line rounded-md px-3 py-2 text-sm focus-ring"
                    />
                    <p className="text-xs text-ash mt-1">
                        Used only to convert a TZS amount to USD for PayPal, which doesn't support TZS directly.
                        The local gateways (AzamPay, Selcom, PawaPay) charge in TZS and don't use this. Keep this roughly in line with the real rate.
                    </p>
                </div>

                <div>
                    <label htmlFor="maxQtyPerLine" className="text-xs text-ash block mb-1">Max quantity of one item per cart line</label>
                    <input
                        id="maxQtyPerLine"
                        type="number"
                        min="1"
                        max="10000"
                        step="1"
                        required
                        value={maxQtyPerLine}
                        onChange={(e) => setMaxQtyPerLine(e.target.value)}
                        className="w-full border border-line rounded-md px-3 py-2 text-sm focus-ring"
                    />
                    <label htmlFor="maxCartLines" className="text-xs text-ash block mb-1 mt-3">Max different items in one cart</label>
                    <input
                        id="maxCartLines"
                        type="number"
                        min="1"
                        max="500"
                        step="1"
                        required
                        value={maxCartLines}
                        onChange={(e) => setMaxCartLines(e.target.value)}
                        className="w-full border border-line rounded-md px-3 py-2 text-sm focus-ring"
                    />
                    <p className="text-xs text-ash mt-1">
                        Cart caps that blunt scripted cart-flooding. Defaults are 500 per line and 100 lines; changes apply to the next add-to-cart.
                    </p>
                </div>

                <div>
                    <label htmlFor="retentionDays" className="text-xs text-ash block mb-1">Keep approved verification documents for (days)</label>
                    <input
                        id="retentionDays"
                        type="number"
                        min="0"
                        max="3650"
                        step="1"
                        value={retentionDays}
                        onChange={(e) => setRetentionDays(e.target.value)}
                        className="w-full border border-line rounded-md px-3 py-1.5 text-sm"
                    />
                    <p className="text-xs text-ash mt-1">0 keeps them indefinitely. Otherwise the stored file is deleted that many days after approval; the review record stays.</p>
                </div>

                <div>
                    <label htmlFor="usernameBlocklist" className="text-xs text-ash block mb-1">Blocked usernames (comma-separated)</label>
                    <textarea
                        id="usernameBlocklist"
                        rows={2}
                        maxLength={1000}
                        value={usernameBlocklist}
                        onChange={(e) => setUsernameBlocklist(e.target.value)}
                        className="w-full border border-line rounded-md px-3 py-1.5 text-sm"
                    />
                    <p className="text-xs text-ash mt-1">Words that can't be used as a username or as a dot/underscore-separated part of one. Words like admin, support and nexora are always blocked.</p>
                </div>

                <div>
                    <label htmlFor="sponsorshipRate" className="text-xs text-ash block mb-1">Sponsorship daily rate (TZS)</label>
                    <input
                        id="sponsorshipRate"
                        type="number"
                        min="0"
                        step="500"
                        required
                        value={sponsorshipRate}
                        onChange={(e) => setSponsorshipRate(e.target.value)}
                        className="w-full border border-line rounded-md px-3 py-2 text-sm focus-ring"
                    />
                    <p className="text-xs text-ash mt-1">
                        What a seller pays per day to sponsor one product (Sponsorship page). A running
                        campaign keeps the rate it was purchased at even if you change this later.
                    </p>
                </div>

                <div>
                    <label htmlFor="featuredStoreRate" className="text-xs text-ash block mb-1">Featured store daily rate (TZS)</label>
                    <input
                        id="featuredStoreRate"
                        type="number"
                        min="0"
                        step="500"
                        required
                        value={featuredStoreRate}
                        onChange={(e) => setFeaturedStoreRate(e.target.value)}
                        className="w-full border border-line rounded-md px-3 py-2 text-sm focus-ring"
                    />
                    <p className="text-xs text-ash mt-1">
                        What a seller pays per day to rank first in a department's Featured stores row
                        (Featured stores page). A running campaign keeps the rate it was purchased at
                        even if you change this later.
                    </p>
                </div>

                <HolidayThemeSettings
                    enabled={holidayEnabled}
                    onEnabledChange={setHolidayEnabled}
                    mode={holidayMode}
                    onModeChange={setHolidayMode}
                    startDate={holidayStart}
                    onStartDateChange={setHolidayStart}
                    endDate={holidayEnd}
                    onEndDateChange={setHolidayEnd}
                    celebrationEnabled={celebrationEnabled}
                    onCelebrationEnabledChange={setCelebrationEnabled}
                    status={settings.holiday_theme_status}
                />

                <div className="border-t border-line pt-5">
                    <div className="flex items-start justify-between gap-4 mb-1">
                        <div>
                            <p className="text-xs text-ash block mb-1">Nexora Assistant</p>
                            <p className="text-xs text-ash">
                                Master switch for the AI assistant across the app. Still requires a provider to be
                                configured server-side - turning this off disables AI features immediately even if one is.
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => setAiEnabled(!aiEnabled)}
                            className={`shrink-0 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                                aiEnabled
                                    ? "bg-teal/10 border-teal text-teal"
                                    : "bg-paper border-line text-ash"
                            }`}
                        >
                            {aiEnabled ? "Enabled" : "Disabled"}
                        </button>
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                        <label htmlFor="aiDailyCapUser" className="text-xs text-ash block mb-1">Daily token cap per user</label>
                        <input
                        id="aiDailyCapUser"
                            type="number"
                            min="0"
                            step="1000"
                            required
                            value={aiDailyCapUser}
                            onChange={(e) => setAiDailyCapUser(e.target.value)}
                            className="w-full border border-line rounded-md px-3 py-2 text-sm focus-ring"
                        />
                    </div>

                    <div>
                        <label htmlFor="aiMonthlyCapUser" className="text-xs text-ash block mb-1">Monthly token cap per user</label>
                        <input
                        id="aiMonthlyCapUser"
                            type="number"
                            min="0"
                            step="1000"
                            required
                            value={aiMonthlyCapUser}
                            onChange={(e) => setAiMonthlyCapUser(e.target.value)}
                            className="w-full border border-line rounded-md px-3 py-2 text-sm focus-ring"
                        />
                    </div>

                    <div>
                        <label htmlFor="aiDailyCapGlobal" className="text-xs text-ash block mb-1">Daily token cap (global)</label>
                        <input
                        id="aiDailyCapGlobal"
                            type="number"
                            min="0"
                            step="1000"
                            required
                            value={aiDailyCapGlobal}
                            onChange={(e) => setAiDailyCapGlobal(e.target.value)}
                            className="w-full border border-line rounded-md px-3 py-2 text-sm focus-ring"
                        />
                    </div>

                    <div>
                        <label htmlFor="aiMonthlyCapGlobal" className="text-xs text-ash block mb-1">Monthly token cap (global)</label>
                        <input
                        id="aiMonthlyCapGlobal"
                            type="number"
                            min="0"
                            step="1000"
                            required
                            value={aiMonthlyCapGlobal}
                            onChange={(e) => setAiMonthlyCapGlobal(e.target.value)}
                            className="w-full border border-line rounded-md px-3 py-2 text-sm focus-ring"
                        />
                    </div>
                </div>
                <p className="text-xs text-ash -mt-3">
                    Once either the daily or monthly cap is reached, Nexora Assistant falls back to its non-AI
                    behavior platform-wide (or for that user, for the per-user caps) until the window resets.
                </p>

                {aiUsage && (
                    <div className="border border-line rounded-md p-3 bg-paper">
                        <p className="text-xs text-ash font-medium mb-2">Current usage (global)</p>
                        <div className="grid grid-cols-2 gap-3 text-xs">
                            <div>
                                <p className="text-ash">Today</p>
                                <p className="font-medium">
                                    {Number(aiUsage.dailyTokensUsedGlobal).toLocaleString()}
                                    {" / "}
                                    {Number(aiDailyCapGlobal || 0).toLocaleString()} tokens
                                </p>
                            </div>
                            <div>
                                <p className="text-ash">This month</p>
                                <p className="font-medium">
                                    {Number(aiUsage.monthlyTokensUsedGlobal).toLocaleString()}
                                    {" / "}
                                    {Number(aiMonthlyCapGlobal || 0).toLocaleString()} tokens
                                </p>
                            </div>
                        </div>
                    </div>
                )}

                {aiQuality.length > 0 && (
                    <div className="border border-line rounded-md p-3 bg-paper">
                        <p className="text-xs text-ash font-medium mb-1">AI quality — last 7 days</p>
                        <p className="text-[11px] text-ash mb-2">
                            How often each feature actually got an AI reply vs. fell back to its plain-template
                            behavior (provider unavailable, a spend cap, or a reply that couldn't be used).
                            A feature stuck near 100% isn't broken - it's silently getting no AI benefit, which
                            is worth investigating (provider config, spend caps).
                        </p>
                        <div className="space-y-1.5">
                            {aiQuality.map((row) => (
                                <div key={row.feature} className="flex items-center justify-between gap-3 text-xs">
                                    <span className="text-ink truncate">
                                        {AI_FEATURE_LABELS[row.feature] || row.feature}
                                    </span>
                                    <span
                                        className={`shrink-0 font-medium ${
                                            row.fallbackRatePercent >= 50 ? "text-coral" : "text-ash"
                                        }`}
                                    >
                                        {row.fallbackRatePercent}% fallback ({row.total} call{row.total === 1 ? "" : "s"})
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                <Button
                    type="submit"
                    disabled={saving}
                >
                    {saving ? "Saving…" : "Save settings"}
                </Button>
            </form>
        </div>
    );
}
