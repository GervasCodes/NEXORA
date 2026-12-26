// Line/trend chart - same props as BarChart so the two are interchangeable
// behind a view toggle.
import ChartFrame from "./ChartFrame";

export default function LineChart({ highlightLabel = "projected", ...props }) {
    return (
        <ChartFrame {...props} highlightLabel={highlightLabel}>
            {({ points, scaleMax, active, pointProps }) => {
                const min = Math.min(0, ...points.map((p) => p.value));
                const range = scaleMax - min || 1;
                // Points sit in the middle of equal columns (0..100 both ways).
                const placed = points.map((p, i) => ({
                    ...p,
                    x: ((i + 0.5) / points.length) * 100,
                    y: 100 - ((p.value - min) / range) * 100,
                }));
                // Solid up to the first projected point, dashed after it.
                const split = placed.findIndex((p) => p.highlighted);
                const solid = split === -1 ? placed : placed.slice(0, split + 1);
                const projected = split === -1 ? [] : placed.slice(split);
                const toPath = (pts) => pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(" ");

                return (
                    <>
                        <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full overflow-visible">
                            {solid.length > 1 && <path d={toPath(solid)} fill="none" strokeWidth="2" vectorEffect="non-scaling-stroke" className="stroke-azure-deep" />}
                            {projected.length > 1 && <path d={toPath(projected)} fill="none" strokeWidth="2" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" className="stroke-mango-dark" />}
                        </svg>
                        <div className="relative flex h-full">
                            {placed.map((p, i) => (
                                <button key={i} {...pointProps(i)} className="relative flex-1 min-w-0 h-full focus-ring">
                                    <span
                                        className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ${p.highlighted ? "bg-mango" : "bg-azure-deep"} ${i === active ? "w-3 h-3 ring-2 ring-ink" : "w-1.5 h-1.5"}`}
                                        style={{ top: `${p.y}%` }}
                                    />
                                </button>
                            ))}
                        </div>
                    </>
                );
            }}
        </ChartFrame>
    );
}
