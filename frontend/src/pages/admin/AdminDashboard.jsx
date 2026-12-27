import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../api/client";
import { formatMoney } from "../../utils/format";
import { useSocket } from "../../context/SocketContext";
import BarChart from "../../components/BarChart";
import LineChart from "../../components/LineChart";
import PeriodComparisonCard from "../../components/PeriodComparisonCard";
import PageLoader from "../../components/PageLoader";
import NexoraAdminInsights from "../../components/ai/NexoraAdminInsights";
import PageMeta from "../../components/PageMeta";
import CollapsibleSection from "../../components/CollapsibleSection";
import { WelcomeBanner, TrendCard, GoalRing, BarsCard, ShareCard } from "../../components/dashboard/DashboardCards";
import { useAuth } from "../../context/AuthContext";

// Queue counts drive the health strip. Keys match /admin/queue-counts, which
// is also what the side navigation badges read.
const HEALTH_ITEMS = [
    { key: "verifications", label: "Verifications waiting", to: "/admin/account-verifications" },
    { key: "withdrawals", label: "Withdrawals waiting", to: "/admin/withdrawals" },
    { key: "disputes", label: "Open disputes", to: "/admin/disputes" },
    { key: "fraud_flags", label: "Fraud flags", to: "/admin/fraud" },
    { key: "efd_failed", label: "EFD failures", to: "/admin/efd" },
    { key: "support_chats", label: "Support chats", to: "/admin/support" }
];

const RANGE_PRESETS = [
    { value: 7, label: "7 days" },
    { value: 30, label: "30 days" },
    { value: 90, label: "90 days" }
];

// Local calendar day, not toISOString()'s UTC day - in East Africa (UTC+3)
// toISOString() still reads as "yesterday" for the first 3 hours after
// midnight, which used to make the "7/30/90 days" presets here resolve to a
// different date range than the matching presets on SellerOverview.jsx (same
// fix already applied there and in SellerAvailability.jsx) - so the two
// dashboards could show different totals for what looked like the same
// period.
const isoDay = (d) => d.toLocaleDateString("en-CA");

export default function AdminDashboard() {
    const { socket } = useSocket();
    const { user } = useAuth();
    const [stats, setStats] = useState(null);
    const [analytics, setAnalytics] = useState(null);
    const [servicesAnalytics, setServicesAnalytics] = useState(null);
    // Analytics & Business Metrics - GMV / take rate / repeat
    // buyers / provider retention, blended across products + services.
    const [businessMetrics, setBusinessMetrics] = useState(null);
    // Advanced Analytics - period comparison, top customers,
    // seller leaderboard.
    const [advancedAnalytics, setAdvancedAnalytics] = useState(null);
    const [loading, setLoading] = useState(true);
    const [live, setLive] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [exportingType, setExportingType] = useState(null);
    // Trend view toggle - Bar/Line render the exact same chartData, this
    // just swaps which of the two chart components draws it.
    const [chartView, setChartView] = useState("bar");
    //  (UI/UX remediation) - the dashboard used to be one long
    // scroll of every section stacked vertically with no way to jump
    // around it. Tabs group the same sections (nothing here changes
    // what data loads or what any control does) into four focused
    // views instead: Overview (snapshot + live insights), Sales
    // (business metrics + product-side analytics), Services
    // (services-marketplace analytics), Growth (advanced
    // analytics/period comparison). All four still load together on
    // mount - only which one is visible changes when switching tabs.
    const [activeTab, setActiveTab] = useState("overview");
    // Analytics Visualization - custom date-range selection
    // for the Advanced analytics section. Kept as plain yyyy-mm-dd
    // strings (what <input type="date"> gives you) - only parsed into
    // Dates / sent to the API when "Apply" is clicked, not on every
    // keystroke.
    const [customStart, setCustomStart] = useState("");
    const [customEnd, setCustomEnd] = useState("");
    const [customRangeError, setCustomRangeError] = useState("");
    const [loadingCustomRange, setLoadingCustomRange] = useState(false);
    // Which sticky range preset is active: a number of days, "custom", or null (default window).
    const [rangePreset, setRangePreset] = useState(null);
    const [queueCounts, setQueueCounts] = useState({});

    const load = useCallback((range) => {
        api.get("/admin/queue-counts")
            .then(({ data }) => setQueueCounts(data.data || {}))
            .catch(() => {});

        const advancedParams = range && range.start && range.end
            ? { params: { start: range.start, end: range.end } }
            : undefined;

        return Promise.all([
            api.get("/admin/dashboard"),
            api.get("/admin/analytics"),
            api.get("/admin/analytics/services"),
            api.get("/admin/analytics/business"),
            api.get("/admin/analytics/advanced", advancedParams)
        ]).then(([dashboardRes, analyticsRes, servicesAnalyticsRes, businessMetricsRes, advancedRes]) => {
            setStats(dashboardRes.data.data);
            setAnalytics(analyticsRes.data.data);
            setServicesAnalytics(servicesAnalyticsRes.data.data);
            setBusinessMetrics(businessMetricsRes.data.data);
            setAdvancedAnalytics(advancedRes.data.data);
        });
    }, []);

    // Re-fetches just the advanced-analytics section with the chosen
    // custom range - doesn't touch the rest of the dashboard, so picking
    // a date range doesn't re-flash the stat cards/charts above it.
    const applyCustomRange = useCallback(() => {
        setCustomRangeError("");
        if (!customStart || !customEnd) {
            setCustomRangeError("Pick both a start and end date.");
            return;
        }
        if (new Date(customEnd) <= new Date(customStart)) {
            setCustomRangeError("End date must be after start date.");
            return;
        }
        setLoadingCustomRange(true);
        setRangePreset("custom");
        api.get("/admin/analytics/advanced", { params: { start: customStart, end: customEnd } })
            .then(({ data }) => setAdvancedAnalytics(data.data))
            .catch((err) => setCustomRangeError(err.response?.data?.message || "Couldn't load that range."))
            .finally(() => setLoadingCustomRange(false));
    }, [customStart, customEnd]);

    // Sticky range presets (7 / 30 / 90 days). They fill the same start/end
    // pair the custom range uses, so the advanced section and its deltas
    // follow the chosen window without a separate code path.
    const applyPreset = useCallback((days) => {
        setCustomRangeError("");
        if (days == null) {
            setRangePreset(null);
            setCustomStart("");
            setCustomEnd("");
            load();
            return;
        }
        const end = new Date();
        const start = new Date();
        start.setDate(end.getDate() - days);
        const startStr = isoDay(start);
        const endStr = isoDay(end);
        setCustomStart(startStr);
        setCustomEnd(endStr);
        setRangePreset(days);
        setLoadingCustomRange(true);
        api.get("/admin/analytics/advanced", { params: { start: startStr, end: endStr } })
            .then(({ data }) => setAdvancedAnalytics(data.data))
            .catch((err) => setCustomRangeError(err.response?.data?.message || "Couldn't load that range."))
            .finally(() => setLoadingCustomRange(false));
    }, [load]);

    // Auth is a Bearer token (see api/client.js), so a plain <a href> to
    // the export endpoint wouldn't carry it - fetch as a blob instead and
    // trigger the download client-side.
    const handleExportCsv = useCallback(() => {
        setExporting(true);
        api.get("/admin/analytics/business/export?days=90", { responseType: "blob" })
            .then((response) => {
                const url = window.URL.createObjectURL(new Blob([response.data]));
                const link = document.createElement("a");
                link.href = url;
                link.download = "nexora-gmv-90d.csv";
                document.body.appendChild(link);
                link.click();
                link.remove();
                window.URL.revokeObjectURL(url);
            })
            .finally(() => setExporting(false));
    }, []);

    // Same blob-download pattern as handleExportCsv above, parameterized
    // for the two Advanced Analytics CSVs (top customers / seller
    // leaderboard).
    const handleExportAdvancedCsv = useCallback((type) => {
        setExportingType(type);
        api.get(`/admin/analytics/advanced/export?type=${type}`, { responseType: "blob" })
            .then((response) => {
                const url = window.URL.createObjectURL(new Blob([response.data]));
                const link = document.createElement("a");
                link.href = url;
                link.download = `nexora-${type}.csv`;
                document.body.appendChild(link);
                link.click();
                link.remove();
                window.URL.revokeObjectURL(url);
            })
            .finally(() => setExportingType(null));
    }, []);

    useEffect(() => {
        load().finally(() => setLoading(false));
    }, [load]);

    
    useEffect(() => {
        if (!socket) return;

        const handleStatsChanged = () => {
            setLive(true);
            load().finally(() => setTimeout(() => setLive(false), 600));
        };

        socket.on("admin:stats_changed", handleStatsChanged);
        return () => socket.off("admin:stats_changed", handleStatsChanged);
    }, [socket, load]);

    if (loading) return <PageLoader />;
    if (!stats) return <p className="text-coral">Couldn't load dashboard stats.</p>;

    const chartData = analytics
        ? [
            ...analytics.dailySales,
            ...analytics.forecast.map((d) => ({ ...d, projected: true }))
        ]
        : [];

    // Growth - services counterpart of chartData above.
    const bookingChartData = servicesAnalytics
        ? [
            ...servicesAnalytics.dailyBookingSales,
            ...servicesAnalytics.forecast.map((d) => ({ ...d, projected: true }))
        ]
        : [];

    return (
        <div>
            <PageMeta title="Admin Dashboard" noIndex />
            <div className="flex items-center gap-3 mb-6">
                <h1 className="font-display text-2xl">Platform overview</h1>
                {live && <span className="text-xs text-teal flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-teal animate-pulse" /> Updating…
                </span>}
            </div>

            {/* Health strip: the things that need an admin's attention, plus
                today's money and activity. Each queue tile links to its page. */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2 mb-4" aria-label="Platform health">
                {HEALTH_ITEMS.map((item) => {
                    const count = queueCounts[item.key] ?? 0;
                    return (
                        <Link
                            key={item.key}
                            to={item.to}
                            className="border border-line rounded-lg px-3 py-2.5 hover:border-ink transition-colors"
                        >
                            <p className="text-[11px] uppercase tracking-wide text-ash leading-tight">{item.label}</p>
                            <p className={`text-lg font-medium price flex items-center gap-1.5 ${count > 0 ? "text-coral" : ""}`}>
                                {count}
                                {count > 0 && <span className="w-1.5 h-1.5 rounded-full bg-coral" aria-hidden="true" />}
                            </p>
                        </Link>
                    );
                })}
                {businessMetrics && (
                    <>
                        <div className="border border-line rounded-lg px-3 py-2.5">
                            <p className="text-[11px] uppercase tracking-wide text-ash leading-tight">GMV today</p>
                            <p className="text-lg font-medium price">{formatMoney(businessMetrics.gmv.today)}</p>
                        </div>
                        <div className="border border-line rounded-lg px-3 py-2.5">
                            <p className="text-[11px] uppercase tracking-wide text-ash leading-tight">Active today</p>
                            <p className="text-lg font-medium price">{businessMetrics.activeUsers.total.dau}</p>
                        </div>
                    </>
                )}
            </div>

            {/* Sticky range selector: stays visible while scrolling the
                sections below, and drives the advanced analytics window
                and every delta figure. */}
            <div className="sticky top-0 z-20 -mx-4 sm:mx-0 px-4 sm:px-0 py-2 bg-paper/95 backdrop-blur border-b border-line mb-6 flex flex-wrap items-center gap-2">
                <span className="text-xs text-ash mr-1">Range</span>
                <button
                    type="button"
                    onClick={() => applyPreset(null)}
                    aria-pressed={rangePreset === null}
                    className={`text-xs px-2.5 py-1 rounded-md border transition-colors ${rangePreset === null ? "bg-ink text-paper border-ink" : "border-line hover:border-ink"}`}
                >
                    Default
                </button>
                {RANGE_PRESETS.map((p) => (
                    <button
                        key={p.value}
                        type="button"
                        onClick={() => applyPreset(p.value)}
                        disabled={loadingCustomRange}
                        aria-pressed={rangePreset === p.value}
                        className={`text-xs px-2.5 py-1 rounded-md border transition-colors disabled:opacity-50 ${rangePreset === p.value ? "bg-ink text-paper border-ink" : "border-line hover:border-ink"}`}
                    >
                        {p.label}
                    </button>
                ))}
                {rangePreset === "custom" && <span className="text-xs text-ash">Custom: {customStart} → {customEnd}</span>}
                {loadingCustomRange && <span className="text-xs text-ash">Updating…</span>}
            </div>

            {/* Section tabs - everything below still loads together on
                mount (see the Promise.all in `load` above); this only
                changes which already-loaded section is visible, so
                switching tabs is instant and never re-fetches. */}
            <div className="flex items-center gap-1 border-b border-line mb-8 overflow-x-auto">
                {[
                    { key: "overview", label: "Overview" },
                    { key: "sales", label: "Sales" },
                    { key: "services", label: "Services marketplace" },
                    { key: "growth", label: "Growth" }
                ].map((tab) => (
                    <button
                        key={tab.key}
                        type="button"
                        onClick={() => setActiveTab(tab.key)}
                        className={`shrink-0 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors ${
                            activeTab === tab.key
                                ? "border-ink text-ink"
                                : "border-transparent text-ash hover:text-ink"
                        }`}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>

            {activeTab === "overview" && (
                <>
                    <WelcomeBanner
                        title={user?.first_name ? `Welcome back, ${user.first_name}` : "Welcome back"}
                        text={`${stats.orders.pending} pending orders${businessMetrics ? ` and ${formatMoney(businessMetrics.gmv.today)} GMV today` : ""}`}
                        actionLabel="View analytics"
                        onAction={() => setActiveTab("sales")}
                    />

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
                        <TrendCard
                            className="lg:col-span-2"
                            label="Total revenue (paid)"
                            value={formatMoney(stats.revenue)}
                            growth={advancedAnalytics?.periodComparison?.month?.growthPercent}
                            points={(analytics?.dailySales || []).map((d) => d.revenue)}
                            caption="Daily sales, last 14 days"
                        />
                        <GoalRing
                            percent={stats.orders.total ? Math.round((stats.orders.delivered / stats.orders.total) * 100) : 0}
                            label="Orders delivered"
                            detail={`${stats.orders.delivered} of ${stats.orders.total} orders`}
                        />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-4">
                        <BarsCard
                            label="Orders"
                            value={stats.orders.total}
                            caption="All orders"
                            chips={[
                                ["Delivered", stats.orders.delivered, "bg-teal"],
                                ["Pending", stats.orders.pending, "bg-mango"],
                                ["Cancelled", stats.orders.cancelled, "bg-coral"]
                            ]}
                            data={(analytics?.dailySales || []).slice(-7).map((d) => ({ label: d.label, value: d.order_count }))}
                        />
                        <ShareCard
                            label="Users"
                            value={stats.users.buyers + stats.users.sellers + stats.users.delivery_agents}
                            rows={[
                                ["Buyers", stats.users.buyers],
                                ["Sellers", stats.users.sellers],
                                ["Delivery agents", stats.users.delivery_agents]
                            ]}
                        />
                        {businessMetrics && (
                            <ShareCard
                                label="Buyer funnel"
                                value={`${businessMetrics.repeatBuyers.repeatRatePercent}%`}
                                caption="Buyers who came back"
                                rows={[
                                    ["Registered buyers", stats.users.buyers],
                                    ["Paying buyers", businessMetrics.repeatBuyers.totalBuyers],
                                    ["Repeat buyers", businessMetrics.repeatBuyers.repeatBuyers]
                                ]}
                            />
                        )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
                        <Stat label="Active products" value={`${stats.products.active} / ${stats.products.total}`} />
                        <Stat label="Active services" value={stats.services.active} />
                        <Stat label="Bookings (completed)" value={`${stats.bookings.completed} / ${stats.bookings.total}`} />
                        <Stat label="Booking revenue (paid)" value={formatMoney(stats.bookingRevenue)} mono />
                        <Stat label="Failed emails" value={stats.email?.failed ?? 0} />
                    </div>

                    <NexoraAdminInsights />
                </>
            )}

            {activeTab === "sales" && (
                <>
            {businessMetrics && (
                <CollapsibleSection
                    id="business-metrics"
                    title="Business metrics"
                    actions={(
                        <button
                            type="button"
                            onClick={handleExportCsv}
                            disabled={exporting}
                            className="text-xs text-teal hover:underline disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {exporting ? "Preparing CSV…" : "Export GMV CSV (90d) ↓"}
                        </button>
                    )}
                >

                    <p className="text-xs uppercase tracking-widest text-ash mb-3">
                        GMV (Gross Merchandise Value) · products + services
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
                        <Stat label="GMV today" value={formatMoney(businessMetrics.gmv.today)} mono />
                        <Stat
                            label="GMV (7d)"
                            value={formatMoney(businessMetrics.gmv.last7Days)}
                            mono
                            delta={advancedAnalytics?.periodComparison?.week?.growthPercent ?? null}
                        />
                        <Stat
                            label="GMV (30d)"
                            value={formatMoney(businessMetrics.gmv.last30Days)}
                            mono
                            delta={advancedAnalytics?.periodComparison?.month?.growthPercent ?? null}
                        />
                        <Stat label="GMV (all-time)" value={formatMoney(businessMetrics.gmv.allTime)} mono />
                    </div>

                    <p className="text-xs uppercase tracking-widest text-ash mb-3">
                        Active users · anyone with an authenticated request in the window
                    </p>
                    {/* 2 columns on narrow phones (3 equal columns left each
                        DAU/WAU/MAU figure too cramped to read comfortably
                        at ~110px wide), 3 from sm: up - matches the
                        grid-cols-1 sm:grid-cols-3 block just below it. */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-6">
                        <Stat label="Daily active" value={businessMetrics.activeUsers.total.dau} />
                        <Stat label="Weekly active" value={businessMetrics.activeUsers.total.wau} />
                        <Stat label="Monthly active" value={businessMetrics.activeUsers.total.mau} />
                    </div>
                    <div className="flex flex-wrap gap-4 text-xs text-ash mb-6">
                        {Object.entries(businessMetrics.activeUsers.byRole).map(([role, counts]) => (
                            <span key={role} className="capitalize">
                                {role.replace("_", " ")}: {counts.dau} today / {counts.wau} this week / {counts.mau} this month
                            </span>
                        ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mb-6">
                        <div className="border border-line rounded-lg p-5">
                            <p className="text-xs uppercase tracking-widest text-ash mb-3">Take rate</p>
                            <p className="text-2xl font-medium price mb-1">{businessMetrics.takeRate.blendedRatePercent}%</p>
                            <p className="text-xs text-ash mb-3">
                                {formatMoney(businessMetrics.takeRate.commissionRevenue)} commission earned on{" "}
                                {formatMoney(businessMetrics.takeRate.gmv)} GMV credited so far
                            </p>
                            <div className="flex justify-between text-xs text-ash">
                                <span>Products: {businessMetrics.takeRate.products.ratePercent}%</span>
                                <span>Services: {businessMetrics.takeRate.services.ratePercent}%</span>
                            </div>
                        </div>

                        <div className="border border-line rounded-lg p-5">
                            <p className="text-xs uppercase tracking-widest text-ash mb-3">Repeat buyers</p>
                            <p className="text-2xl font-medium price mb-1">{businessMetrics.repeatBuyers.repeatRatePercent}%</p>
                            <p className="text-xs text-ash mb-3">
                                {businessMetrics.repeatBuyers.repeatBuyers} of {businessMetrics.repeatBuyers.totalBuyers} buyers
                                have more than one paid order or booking
                            </p>
                            <div className="flex justify-between text-xs text-ash">
                                <span>Active (30d): {businessMetrics.repeatBuyers.last30Days.activeBuyers}</span>
                                <span>Returning: {businessMetrics.repeatBuyers.last30Days.returningBuyers}</span>
                                <span>New: {businessMetrics.repeatBuyers.last30Days.newBuyers}</span>
                            </div>
                        </div>

                        <div className="border border-line rounded-lg p-5">
                            <p className="text-xs uppercase tracking-widest text-ash mb-3">Provider retention</p>
                            <p className="text-2xl font-medium price mb-1">{businessMetrics.providerRetention.retentionRatePercent}%</p>
                            <p className="text-xs text-ash mb-3">
                                {businessMetrics.providerRetention.retained} of {businessMetrics.providerRetention.activePrior} providers
                                active in the prior 30 days are still active now
                            </p>
                            <div className="flex justify-between text-xs text-ash">
                                <span>Active now: {businessMetrics.providerRetention.activeCurrent}</span>
                                <span>Churned: {businessMetrics.providerRetention.churned}</span>
                                <span>New: {businessMetrics.providerRetention.newProviders}</span>
                            </div>
                        </div>
                    </div>
                </CollapsibleSection>
            )}

            {analytics && (
                <CollapsibleSection id="daily-sales" title="Daily sales" subtitle="Last 14 days with a 7-day forecast">
                    <div className="border border-line rounded-lg p-5 mb-6">
                        <div className="flex items-center justify-between mb-4">
                            <p className="text-xs uppercase tracking-widest text-ash">
                                Daily sales · last 14 days + 7-day forecast
                            </p>
                            <div className="flex items-center gap-3">
                                <div className="flex items-center border border-line rounded-md overflow-hidden text-[11px]">
                                    <button
                                        type="button"
                                        onClick={() => setChartView("bar")}
                                        className={`px-2 py-1 transition-colors ${chartView === "bar" ? "bg-azure text-paper" : "text-ash hover:bg-line/30"}`}
                                    >
                                        Bar
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setChartView("line")}
                                        className={`px-2 py-1 transition-colors ${chartView === "line" ? "bg-azure text-paper" : "text-ash hover:bg-line/30"}`}
                                    >
                                        Line
                                    </button>
                                </div>
                                <span className="text-[10px] text-ash flex items-center gap-1">
                                    <span className="w-2 h-2 bg-mango/40 border border-dashed border-mango-dark rounded-sm" /> Projected
                                </span>
                            </div>
                        </div>
                        {chartView === "bar" ? (
                            <BarChart
                                data={chartData}
                                labelKey="label"
                                valueKey="revenue"
                                formatValue={(v) => formatMoney(v)}
                                highlightKey="projected"
                            />
                        ) : (
                            <LineChart
                                data={chartData}
                                labelKey="label"
                                valueKey="revenue"
                                formatValue={(v) => formatMoney(v)}
                                highlightKey="projected"
                            />
                        )}
                        <p className="text-[11px] text-ash mt-3">
                            Forecast is a straight trend line fit to the last 30 days of revenue - a rough
                            directional estimate, not a guarantee.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-6">
                        <div className="border border-line rounded-lg p-5">
                            <p className="text-xs uppercase tracking-widest text-ash mb-4">Top products</p>
                            {analytics.topProducts.length === 0 ? (
                                <p className="text-ash text-sm">No paid orders yet.</p>
                            ) : (
                                <ul className="divide-y divide-line">
                                    {analytics.topProducts.map((p, i) => (
                                        <li key={p.id} className="py-2.5 flex items-center gap-3 text-sm">
                                            <span className="text-ash text-xs w-4 shrink-0">{i + 1}</span>
                                            <Link to={`/products/${p.slug}`} className="flex-1 min-w-0 truncate hover:text-teal transition-colors">
                                                {p.name}
                                            </Link>
                                            <span className="price text-xs text-ash shrink-0">{p.units_sold} sold</span>
                                            <span className="price text-xs font-medium shrink-0">{formatMoney(p.revenue)}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>

                        <div className="border border-line rounded-lg p-5">
                            <p className="text-xs uppercase tracking-widest text-ash mb-4">Top sellers</p>
                            {analytics.topSellers.length === 0 ? (
                                <p className="text-ash text-sm">No paid orders yet.</p>
                            ) : (
                                <ul className="divide-y divide-line">
                                    {analytics.topSellers.map((s, i) => (
                                        <li key={s.user_id} className="py-2.5 flex items-center gap-2 text-sm">
                                            <span className="text-ash text-xs w-4 shrink-0">{i + 1}</span>
                                            <span className="flex-1 min-w-0 truncate">
                                                {s.store_name}
                                                {(s.is_verified === 1 || s.is_verified === true) && (
                                                    <span className="ml-1.5 text-[10px] text-teal font-semibold uppercase align-middle">Verified</span>
                                                )}
                                            </span>
                                            <span className="price text-xs text-ash shrink-0">{s.order_count} orders</span>
                                            <span className="price text-xs font-medium shrink-0">{formatMoney(s.revenue)}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </div>

                    <Link to="/admin/fraud" className="text-sm text-teal hover:underline block mb-10">
                        Review flagged orders & sellers →
                    </Link>
                </CollapsibleSection>
            )}
                </>
            )}

            {activeTab === "growth" && (
            <>
            {advancedAnalytics && (
                <CollapsibleSection id="advanced-analytics" title="Advanced analytics" subtitle="Period comparison, top customers and seller leaderboard">

                    <div className="border border-line rounded-lg p-4 mb-6">
                        <p className="text-xs uppercase tracking-widest text-ash mb-3">Custom date range</p>
                        <div className="flex flex-wrap items-end gap-3">
                            <label className="text-xs text-ash flex flex-col gap-1">
                                Start
                                <input
                                    type="date"
                                    value={customStart}
                                    onChange={(e) => setCustomStart(e.target.value)}
                                    className="border border-line rounded-md px-2 py-1.5 text-sm"
                                />
                            </label>
                            <label className="text-xs text-ash flex flex-col gap-1">
                                End
                                <input
                                    type="date"
                                    value={customEnd}
                                    onChange={(e) => setCustomEnd(e.target.value)}
                                    className="border border-line rounded-md px-2 py-1.5 text-sm"
                                />
                            </label>
                            <button
                                type="button"
                                onClick={applyCustomRange}
                                disabled={loadingCustomRange}
                                className="text-sm bg-azure text-paper px-3 py-1.5 rounded-md hover:bg-azure-deep transition-colors disabled:opacity-50"
                            >
                                {loadingCustomRange ? "Loading…" : "Apply"}
                            </button>
                            {advancedAnalytics.periodComparison.custom && !loadingCustomRange && (
                                <button
                                    type="button"
                                    onClick={() => { setCustomStart(""); setCustomEnd(""); setCustomRangeError(""); load(); }}
                                    className="text-xs text-ash hover:underline"
                                >
                                    Clear
                                </button>
                            )}
                        </div>
                        {customRangeError && <p className="text-coral text-xs mt-2">{customRangeError}</p>}
                    </div>

                    <p className="text-xs uppercase tracking-widest text-ash mb-3">
                        Period comparison · blended GMV, products + services
                    </p>
                    <div className={`grid grid-cols-1 gap-6 mb-6 ${advancedAnalytics.periodComparison.custom ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
                        <PeriodComparisonCard
                            label="This week vs last week"
                            current={advancedAnalytics.periodComparison.week.current}
                            previous={advancedAnalytics.periodComparison.week.previous}
                            growthPercent={advancedAnalytics.periodComparison.week.growthPercent}
                            formatValue={formatMoney}
                        />
                        <PeriodComparisonCard
                            label="Last 30 days vs prior 30 days"
                            current={advancedAnalytics.periodComparison.month.current}
                            previous={advancedAnalytics.periodComparison.month.previous}
                            growthPercent={advancedAnalytics.periodComparison.month.growthPercent}
                            formatValue={formatMoney}
                        />
                        {advancedAnalytics.periodComparison.custom && (
                            <PeriodComparisonCard
                                label={`${customStart} → ${customEnd}`}
                                current={advancedAnalytics.periodComparison.custom.current}
                                previous={advancedAnalytics.periodComparison.custom.previous}
                                growthPercent={advancedAnalytics.periodComparison.custom.growthPercent}
                                formatValue={formatMoney}
                            />
                        )}
                    </div>

                    {/* Analytics Visualization - GMV bar chart alongside the
                        text cards above, current vs. previous period side by side for
                        week/month/custom so the comparison reads visually, not just as
                        two numbers and a percent badge. */}
                    <div className="border border-line rounded-lg p-5 mb-6">
                        <p className="text-xs uppercase tracking-widest text-ash mb-4">
                            Period comparison, visualized
                        </p>
                        <BarChart
                            data={[
                                { label: "Last week", revenue: advancedAnalytics.periodComparison.week.previous.gmv },
                                { label: "This week", revenue: advancedAnalytics.periodComparison.week.current.gmv },
                                { label: "Prior 30d", revenue: advancedAnalytics.periodComparison.month.previous.gmv },
                                { label: "Last 30d", revenue: advancedAnalytics.periodComparison.month.current.gmv },
                                ...(advancedAnalytics.periodComparison.custom
                                    ? [
                                        { label: "Custom (prior)", revenue: advancedAnalytics.periodComparison.custom.previous.gmv },
                                        { label: "Custom (selected)", revenue: advancedAnalytics.periodComparison.custom.current.gmv }
                                    ]
                                    : [])
                            ]}
                            labelKey="label"
                            valueKey="revenue"
                            formatValue={formatMoney}
                        />
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
                        <div className="border border-line rounded-lg p-5">
                            <div className="flex items-center justify-between mb-4">
                                <p className="text-xs uppercase tracking-widest text-ash">Top customers · platform-wide</p>
                                <button
                                    type="button"
                                    onClick={() => handleExportAdvancedCsv("customers")}
                                    disabled={exportingType === "customers"}
                                    className="text-xs text-teal hover:underline disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {exportingType === "customers" ? "Preparing CSV…" : "Export CSV ↓"}
                                </button>
                            </div>
                            {advancedAnalytics.topCustomers.length === 0 ? (
                                <p className="text-ash text-sm">No paid orders or bookings yet.</p>
                            ) : (
                                <>
                                    <BarChart
                                        data={advancedAnalytics.topCustomers}
                                        labelKey="name"
                                        valueKey="total_spend"
                                        formatValue={formatMoney}
                                    />
                                    <ul className="divide-y divide-line mt-4">
                                        {advancedAnalytics.topCustomers.map((c, i) => (
                                            <li key={c.id} className="py-2.5 flex items-center gap-3 text-sm">
                                                <span className="text-ash text-xs w-4 shrink-0">{i + 1}</span>
                                                <span className="flex-1 min-w-0 truncate">{c.name}</span>
                                                <span className="price text-xs text-ash shrink-0">{c.transaction_count} orders</span>
                                                <span className="price text-xs font-medium shrink-0">{formatMoney(c.total_spend)}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </>
                            )}
                        </div>

                        <div className="border border-line rounded-lg p-5">
                            <div className="flex items-center justify-between mb-4">
                                <p className="text-xs uppercase tracking-widest text-ash">Seller leaderboard</p>
                                <button
                                    type="button"
                                    onClick={() => handleExportAdvancedCsv("leaderboard")}
                                    disabled={exportingType === "leaderboard"}
                                    className="text-xs text-teal hover:underline disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {exportingType === "leaderboard" ? "Preparing CSV…" : "Export CSV ↓"}
                                </button>
                            </div>
                            {advancedAnalytics.sellerLeaderboard.length === 0 ? (
                                <p className="text-ash text-sm">No paid orders or bookings yet.</p>
                            ) : (
                                <>
                                    <BarChart
                                        data={advancedAnalytics.sellerLeaderboard}
                                        labelKey="store_name"
                                        valueKey="total_revenue"
                                        formatValue={formatMoney}
                                    />
                                    <ul className="divide-y divide-line mt-4">
                                        {advancedAnalytics.sellerLeaderboard.map((s) => (
                                            <li key={s.user_id} className="py-2.5 flex items-center gap-2 text-sm">
                                                <span className="text-ash text-xs w-4 shrink-0">{s.rank}</span>
                                                <span className="flex-1 min-w-0 truncate">
                                                    {s.store_name}
                                                    {(s.is_verified === 1 || s.is_verified === true) && (
                                                        <span className="ml-1.5 text-[10px] text-teal font-semibold uppercase align-middle">Verified</span>
                                                    )}
                                                </span>
                                                <span className="price text-xs text-ash shrink-0">{s.total_transactions} txns</span>
                                                <span className="price text-xs font-medium shrink-0">{formatMoney(s.total_revenue)}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </>
                            )}
                            <p className="text-[11px] text-ash mt-3">
                                Blends product-sale revenue and service-booking revenue for each seller, so
                                hybrid merchants are ranked on their full storefront, not just one side of it.
                            </p>
                        </div>
                    </div>
                </CollapsibleSection>
            )}
            </>
            )}

            {activeTab === "services" && (
            <>
            {servicesAnalytics && (
                <CollapsibleSection id="services-marketplace" title="Services marketplace" subtitle="Booking revenue and provider performance">

                    <div className="border border-line rounded-lg p-5 mb-6">
                        <div className="flex items-center justify-between mb-4">
                            <p className="text-xs uppercase tracking-widest text-ash">
                                Daily booking revenue · last 14 days + 7-day forecast
                            </p>
                            <div className="flex items-center gap-3">
                                <div className="flex items-center border border-line rounded-md overflow-hidden text-[11px]">
                                    <button
                                        type="button"
                                        onClick={() => setChartView("bar")}
                                        className={`px-2 py-1 transition-colors ${chartView === "bar" ? "bg-azure text-paper" : "text-ash hover:bg-line/30"}`}
                                    >
                                        Bar
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setChartView("line")}
                                        className={`px-2 py-1 transition-colors ${chartView === "line" ? "bg-azure text-paper" : "text-ash hover:bg-line/30"}`}
                                    >
                                        Line
                                    </button>
                                </div>
                                <span className="text-[10px] text-ash flex items-center gap-1">
                                    <span className="w-2 h-2 bg-mango/40 border border-dashed border-mango-dark rounded-sm" /> Projected
                                </span>
                            </div>
                        </div>
                        {chartView === "bar" ? (
                            <BarChart
                                data={bookingChartData}
                                labelKey="label"
                                valueKey="revenue"
                                formatValue={(v) => formatMoney(v)}
                                highlightKey="projected"
                            />
                        ) : (
                            <LineChart
                                data={bookingChartData}
                                labelKey="label"
                                valueKey="revenue"
                                formatValue={(v) => formatMoney(v)}
                                highlightKey="projected"
                            />
                        )}
                        <p className="text-[11px] text-ash mt-3">
                            Forecast is a straight trend line fit to the last 30 days of booking revenue - a
                            rough directional estimate, not a guarantee.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-6">
                        <div className="border border-line rounded-lg p-5">
                            <p className="text-xs uppercase tracking-widest text-ash mb-4">Top services</p>
                            {servicesAnalytics.topServices.length === 0 ? (
                                <p className="text-ash text-sm">No paid bookings yet.</p>
                            ) : (
                                <ul className="divide-y divide-line">
                                    {servicesAnalytics.topServices.map((s, i) => (
                                        <li key={s.id} className="py-2.5 flex items-center gap-3 text-sm">
                                            <span className="text-ash text-xs w-4 shrink-0">{i + 1}</span>
                                            <Link to={`/services/${s.slug}`} className="flex-1 min-w-0 truncate hover:text-teal transition-colors">
                                                {s.title}
                                            </Link>
                                            <span className="price text-xs text-ash shrink-0">{s.booking_count} bookings</span>
                                            <span className="price text-xs font-medium shrink-0">{formatMoney(s.revenue)}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>

                        <div className="border border-line rounded-lg p-5">
                            <p className="text-xs uppercase tracking-widest text-ash mb-4">Top providers</p>
                            {servicesAnalytics.topProviders.length === 0 ? (
                                <p className="text-ash text-sm">No paid bookings yet.</p>
                            ) : (
                                <ul className="divide-y divide-line">
                                    {servicesAnalytics.topProviders.map((p, i) => (
                                        <li key={p.user_id} className="py-2.5 flex items-center gap-2 text-sm">
                                            <span className="text-ash text-xs w-4 shrink-0">{i + 1}</span>
                                            <span className="flex-1 min-w-0 truncate">
                                                {p.store_name}
                                                {(p.is_verified === 1 || p.is_verified === true) && (
                                                    <span className="ml-1.5 text-[10px] text-teal font-semibold uppercase align-middle">Verified</span>
                                                )}
                                            </span>
                                            <span className="price text-xs text-ash shrink-0">{p.booking_count} bookings</span>
                                            <span className="price text-xs font-medium shrink-0">{formatMoney(p.revenue)}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </div>

                    <div className="border border-line rounded-lg p-5">
                        <p className="text-xs uppercase tracking-widest text-ash mb-4">Revenue by category</p>
                        {servicesAnalytics.categoryPerformance.every((c) => c.booking_count === 0) ? (
                            <p className="text-ash text-sm">No paid bookings yet.</p>
                        ) : (
                            <ul className="divide-y divide-line">
                                {servicesAnalytics.categoryPerformance.map((c) => (
                                    <li key={c.id} className="py-2.5 flex items-center gap-3 text-sm">
                                        <span className="flex-1 min-w-0 truncate">{c.name}</span>
                                        <span className="price text-xs text-ash shrink-0">{c.booking_count} bookings</span>
                                        <span className="price text-xs font-medium shrink-0">{formatMoney(c.revenue)}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </CollapsibleSection>
            )}
            </>
            )}
        </div>
    );
}

function Stat({ label, value, mono, delta }) {
    return (
        <div className="border border-line rounded-lg p-4">
            <p className="text-xs text-ash mb-1">{label}</p>
            <p className={`text-xl font-medium ${mono ? "price" : "font-display"}`}>{value}</p>
            {delta !== undefined && <Delta percent={delta} />}
        </div>
    );
}

// Change versus the previous equivalent window. Null means there was no
// previous data to compare against, which is shown as such rather than as 0%.
function Delta({ percent }) {
    if (percent === null || percent === undefined || Number.isNaN(Number(percent))) {
        return <p className="text-[11px] text-ash mt-1">No prior period data</p>;
    }
    const value = Number(percent);
    const up = value >= 0;
    return (
        <p className={`text-[11px] mt-1 price ${up ? "text-teal" : "text-coral"}`}>
            {up ? "▲" : "▼"} {Math.abs(value).toFixed(1)}% vs prior period
        </p>
    );
}
