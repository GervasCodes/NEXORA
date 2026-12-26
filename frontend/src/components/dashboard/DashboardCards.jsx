// Overview cards for dashboards. Plain SVG and divs, no chart library.
const card = "rounded-xl border border-line bg-paper p-5 shadow-sm min-w-0";

export function WelcomeBanner({ title, text, actionLabel, onAction }) {
    return (
        <div className="rounded-xl bg-gradient-to-r from-emerald-700 to-emerald-950 text-white p-6 mb-4 flex flex-wrap items-center justify-between gap-4">
            <div>
                <h2 className="font-display text-2xl">{title}</h2>
                <p className="text-sm text-white/75 mt-1">{text}</p>
            </div>
            {actionLabel && (
                <button type="button" onClick={onAction} className="text-sm font-medium px-4 py-2 rounded-lg bg-white/15 hover:bg-white/25 focus-ring">
                    {actionLabel} →
                </button>
            )}
        </div>
    );
}

export function TrendCard({ label, value, growth, points, caption, className = "" }) {
    const max = Math.max(1, ...points);
    const xy = points.map((p, i) => `${(i / Math.max(1, points.length - 1)) * 100},${38 - (p / max) * 32}`);
    const hasGrowth = growth !== null && growth !== undefined && !Number.isNaN(Number(growth));
    return (
        <div className={`${card} ${className}`}>
            <p className="text-xs text-ash">{label}</p>
            <p className="text-3xl font-semibold price mt-1">{value}</p>
            {hasGrowth && (
                <p className={`text-xs mt-1 ${Number(growth) >= 0 ? "text-teal" : "text-coral"}`}>
                    {Number(growth) >= 0 ? "▲" : "▼"} {Math.abs(Number(growth)).toFixed(1)}% vs prior 30 days
                </p>
            )}
            {xy.length > 1 && (
                <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="w-full h-24 mt-3 text-teal" role="img" aria-label={caption}>
                    <polygon points={`0,40 ${xy.join(" ")} 100,40`} fill="currentColor" opacity="0.14" />
                    <polyline points={xy.join(" ")} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                </svg>
            )}
            <p className="text-[11px] text-ash mt-1">{caption}</p>
        </div>
    );
}

export function GoalRing({ percent, label, detail }) {
    const r = 42;
    const length = 2 * Math.PI * r;
    return (
        <div className={`${card} flex flex-col items-center justify-center text-center`}>
            <div className="relative w-32 h-32">
                <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90 text-teal" aria-hidden="true">
                    <circle cx="50" cy="50" r={r} fill="none" stroke="currentColor" strokeWidth="8" opacity="0.15" />
                    <circle cx="50" cy="50" r={r} fill="none" stroke="currentColor" strokeWidth="8" strokeLinecap="round"
                        strokeDasharray={length} strokeDashoffset={length * (1 - Math.min(100, percent) / 100)} />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center text-2xl font-semibold price">{percent}%</span>
            </div>
            <p className="text-sm font-medium mt-3">{label}</p>
            <p className="text-xs text-ash">{detail}</p>
        </div>
    );
}

export function BarsCard({ label, value, caption, chips, data }) {
    const max = Math.max(1, ...data.map((d) => d.value));
    return (
        <div className={card}>
            <p className="text-xs text-ash">{label}</p>
            <p className="text-2xl font-semibold price mt-1">{value}</p>
            <p className="text-[11px] text-ash">{caption}</p>
            <div className="flex flex-wrap gap-1.5 mt-3">
                {chips.map(([name, count, dot]) => (
                    <span key={name} className="text-[11px] flex items-center gap-1 px-2 py-0.5 rounded-full border border-line">
                        <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />{name} {count}
                    </span>
                ))}
            </div>
            {data.length > 0 && (
                <div className="flex items-end justify-between gap-2 h-28 mt-4" aria-label="Orders per day, last 7 days">
                    {data.map((d) => (
                        <div key={d.label} className="flex-1 h-full flex flex-col justify-end items-center gap-1" title={`${d.label}: ${d.value}`}>
                            <span className="text-[10px] text-ash">{d.value}</span>
                            <div className="w-3 rounded-t bg-teal" style={{ height: `${(d.value / max) * 70}%`, minHeight: 2 }} />
                            <span className="text-[10px] text-ash whitespace-nowrap">{d.label.split(" ")[1] ?? d.label}</span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

const BAR_COLORS = ["bg-teal", "bg-azure", "bg-mango"];

export function ShareCard({ label, value, caption, rows }) {
    const max = Math.max(1, ...rows.map(([, n]) => n));
    return (
        <div className={card}>
            <p className="text-xs text-ash">{label}</p>
            <p className="text-2xl font-semibold price mt-1">{value}</p>
            {caption && <p className="text-[11px] text-ash">{caption}</p>}
            <ul className="mt-4 space-y-3">
                {rows.map(([name, count], i) => (
                    <li key={name}>
                        <div className="flex justify-between text-xs mb-1">
                            <span className="text-ash">{name}</span>
                            <span className="price font-medium">{count}</span>
                        </div>
                        <div className="h-2 rounded-full bg-line/60 overflow-hidden">
                            <div className={`h-full rounded-full ${BAR_COLORS[i % BAR_COLORS.length]}`} style={{ width: `${(count / max) * 100}%` }} />
                        </div>
                    </li>
                ))}
            </ul>
        </div>
    );
}
