import ChartFrame from "./ChartFrame";

export default function BarChart({ highlightLabel = "projected", ...props }) {
    return (
        <ChartFrame {...props} highlightLabel={highlightLabel}>
            {({ points, scaleMax, active, peak, pointProps }) => (
                <div className="relative flex items-end gap-px sm:gap-1 h-full">
                    {points.map((p, i) => {
                        // Highlighted (forecast / flagged) bars are dashed and muted.
                        const tone = p.highlighted
                            ? "bg-mango/40 border border-dashed border-mango-dark"
                            : i === active || i === peak ? "bg-azure-deep" : "bg-azure";
                        return (
                            <button key={i} {...pointProps(i)} className="flex-1 min-w-0 h-full flex flex-col justify-end focus-ring">
                                <span
                                    className={`block w-full rounded-sm transition-colors ${tone} ${i === active ? "ring-2 ring-ink" : ""}`}
                                    style={{ height: `${Math.max(0, (p.value / scaleMax) * 100)}%`, minHeight: p.value > 0 ? "2px" : 0 }}
                                />
                            </button>
                        );
                    })}
                </div>
            )}
        </ChartFrame>
    );
}
