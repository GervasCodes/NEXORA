/**
 * PercentSpinner - a circular upload loader: a ring that fills clockwise as
 * bytes are sent, a short arc that keeps spinning so it never looks frozen,
 * and the percentage in the middle.
 *
 *  - `value` 0-100  -> ring fills + "42%" in the centre
 *  - `value` omitted -> spinning ring only (duration unknown)
 *
 * Exposes role="progressbar" (aria-valuenow only when determinate).
 */
const SIZE_PX = { sm: 36, md: 56, lg: 80 };
const TEXT = { sm: "text-[10px]", md: "text-xs", lg: "text-base" };
const TONE = { mango: "text-mango", teal: "text-teal", frost: "text-frost", abyss: "text-abyss" };

export default function PercentSpinner({ value, size = "md", tone = "mango", label, className = "" }) {
    const determinate = typeof value === "number" && Number.isFinite(value);
    const pct = determinate ? Math.max(0, Math.min(100, Math.round(value))) : undefined;
    const px = SIZE_PX[size] || SIZE_PX.md;
    const stroke = Math.max(3, Math.round(px / 12));
    const r = (px - stroke) / 2;
    const circumference = 2 * Math.PI * r;
    const offset = determinate ? circumference * (1 - pct / 100) : circumference * 0.75;

    return (
        <div
            role="progressbar"
            aria-label={label || undefined}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className={`relative inline-flex items-center justify-center shrink-0 ${TONE[tone] || TONE.mango} ${className}`}
            style={{ width: px, height: px }}
        >
            <svg width={px} height={px} viewBox={`0 0 ${px} ${px}`} className="absolute inset-0" aria-hidden="true" focusable="false">
                <circle cx={px / 2} cy={px / 2} r={r} fill="none" stroke="currentColor" strokeWidth={stroke} opacity="0.2" />
                {/* the arc that always spins, so a slow connection never looks stuck */}
                <g className="animate-spin" style={{ transformOrigin: "50% 50%" }}>
                    <circle
                        cx={px / 2}
                        cy={px / 2}
                        r={r}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={stroke}
                        strokeLinecap="round"
                        strokeDasharray={`${circumference * 0.18} ${circumference}`}
                        opacity={determinate ? 0.35 : 1}
                    />
                </g>
                {determinate && (
                    <circle
                        cx={px / 2}
                        cy={px / 2}
                        r={r}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={stroke}
                        strokeLinecap="round"
                        strokeDasharray={circumference}
                        strokeDashoffset={offset}
                        transform={`rotate(-90 ${px / 2} ${px / 2})`}
                        style={{ transition: "stroke-dashoffset 200ms ease-out" }}
                    />
                )}
            </svg>
            {determinate && <span className={`relative font-semibold tabular-nums ${TEXT[size] || TEXT.md}`}>{pct}%</span>}
            {label && <span className="sr-only">{label}</span>}
        </div>
    );
}
