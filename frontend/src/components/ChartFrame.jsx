// Shared shell for BarChart and LineChart: headline numbers, a y-axis scale,
// a readout for the chosen point (mouse, touch or arrow keys) and the same
// figures as a table with CSV download. No charting library.
import { useRef, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import en from "../i18n/en";
import { toCsv, chartSummary } from "../utils/chartData";

const LINK = "min-h-[44px] text-xs underline text-ash hover:text-ink focus-ring";

export default function ChartFrame({ data, labelKey, valueKey, formatValue, highlightKey, highlightLabel, children }) {
    // Charts can be rendered outside the language provider; fall back to English.
    const t = useLanguage()?.t || ((key) => en[key] || key);
    const [active, setActive] = useState(null);
    const [showTable, setShowTable] = useState(false);
    const refs = useRef([]);

    if (!data || data.length === 0) {
        return <p className="text-ash text-sm">{t("chart.noData")}</p>;
    }

    const points = data.map((item) => ({
        label: item[labelKey],
        value: Number(item[valueKey]) || 0,
        highlighted: Boolean(highlightKey && item[highlightKey]),
    }));
    const format = (v) => (formatValue ? formatValue(v) : v.toLocaleString("en-US", { maximumFractionDigits: 2 }));
    const { total, average, max, peak } = chartSummary(points);
    const scaleMax = Math.max(max, 1);
    const selected = active === null ? null : points[active];
    const describe = (p) => [p.label, format(p.value), p.highlighted ? highlightLabel : null].filter(Boolean).join(" · ");

    // One tab stop for the whole chart; arrows move between points.
    const pointProps = (i) => ({
        ref: (el) => { refs.current[i] = el; },
        type: "button",
        tabIndex: i === (active ?? 0) ? 0 : -1,
        "aria-label": describe(points[i]),
        onMouseEnter: () => setActive(i),
        onFocus: () => setActive(i),
        onClick: () => setActive(i),
        onKeyDown: (e) => {
            const next = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: points.length - 1 }[e.key];
            if (next === undefined || next < 0 || next >= points.length) return;
            e.preventDefault();
            refs.current[next]?.focus();
        },
    });

    const download = () => {
        const csv = toCsv([[t("chart.label"), t("chart.value")], ...points.map((p) => [p.label ?? "", p.value])]);
        const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = `nexora-${valueKey}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <div>
            <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs mb-2">
                {[["chart.total", total], ["chart.average", average], ["chart.highest", max]].map(([key, v]) => (
                    <div key={key} className="flex gap-1">
                        <dt className="text-ash">{t(key)}</dt>
                        <dd className="font-medium">{format(v)}</dd>
                    </div>
                ))}
            </dl>
            <p className="text-sm min-h-[20px] mb-1" aria-live="polite">
                {selected ? describe(selected) : <span className="text-ash">{t("chart.hint")}</span>}
            </p>
            <div className="flex gap-2">
                <div aria-hidden="true" className="flex flex-col justify-between h-40 text-[10px] leading-none text-ash text-right whitespace-nowrap">
                    <span>{format(scaleMax)}</span>
                    <span>{Number.isInteger(scaleMax / 2) || formatValue ? format(scaleMax / 2) : ""}</span>
                    <span>{format(0)}</span>
                </div>
                <div className="relative flex-1 min-w-0 h-40">
                    {["top-0", "top-1/2", "bottom-0"].map((pos) => (
                        <div key={pos} aria-hidden="true" className={`absolute inset-x-0 ${pos} border-t border-line`} />
                    ))}
                    {children({ points, scaleMax, active, peak, pointProps })}
                </div>
            </div>
            <div className="flex flex-wrap gap-4 mt-1">
                <button type="button" className={LINK} aria-expanded={showTable} onClick={() => setShowTable((v) => !v)}>
                    {t(showTable ? "chart.hideNumbers" : "chart.showNumbers")}
                </button>
                <button type="button" className={LINK} onClick={download}>{t("chart.download")}</button>
            </div>
            {showTable && (
                <div className="max-h-64 overflow-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="text-left text-ash">
                                <th scope="col" className="py-1 font-normal">{t("chart.label")}</th>
                                <th scope="col" className="py-1 font-normal text-right">{t("chart.value")}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {points.map((p, i) => (
                                <tr key={i} className="border-t border-line">
                                    <td className="py-1">{p.label}{p.highlighted ? ` · ${highlightLabel}` : ""}</td>
                                    <td className="py-1 text-right">{format(p.value)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}
