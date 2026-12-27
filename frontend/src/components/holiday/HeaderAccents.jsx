import { useEffect, useState } from "react";
import { useLanguage } from "../../context/LanguageContext";
import { useHoliday } from "../../context/HolidayContext";

// Phase 4: the small decorations that live in the header. Lazy chunk, only
// requested when the holiday theme is visible (see HolidayHeaderAccents.jsx).
// Everything here is pointer-events: none and positioned absolutely, so none
// of it takes space or moves the header.

const GREETING_MS = 8000;
const BULB_COUNT = 22;
// Light version (Data Saver / reduced motion): fewer elements, no animation.
const LITE_BULB_COUNT = 12;
const BULB_COLORS = ["--color-coral", "--color-mango", "--color-teal", "--color-azure-light"];
const GOLD = "#E9B824";

// Keyframes live here, not in index.css, so they ship in this lazy chunk.
const STYLES = `
@keyframes nx-holi-twinkle { 0%, 100% { opacity: .45; } 50% { opacity: 1; } }
@keyframes nx-holi-glint { 0%, 100% { opacity: .5; transform: scale(.8); } 50% { opacity: 1; transform: scale(1.1); } }
@keyframes nx-holi-greet {
    0% { opacity: 0; transform: translateY(-4px); }
    10%, 85% { opacity: 1; transform: translateY(0); }
    100% { opacity: 0; transform: translateY(-2px); }
}
.nx-holi-lite .nx-holi-bulb, .nx-holi-lite .nx-holi-glint, .nx-holi-lite.nx-holi-glint { animation: none; opacity: .9; }
.nx-holi-bulb { animation: nx-holi-twinkle 2.4s ease-in-out infinite; }
@keyframes nx-holi-sway { 0%, 100% { transform: rotate(-3deg); } 50% { transform: rotate(3deg); } }
.nx-holi-ornament { transform-origin: 50% 0; animation: nx-holi-sway 5s ease-in-out infinite; }
.nx-holi-lite .nx-holi-ornament { animation: none; }
.nx-holi-glint { animation: nx-holi-glint 2.8s ease-in-out infinite; }
.nx-holi-greet { animation: nx-holi-greet ${GREETING_MS}ms ease-out forwards; }
@media (prefers-reduced-motion: reduce) {
    .nx-holi-bulb, .nx-holi-glint, .nx-holi-greet, .nx-holi-ornament { animation: none; }
}
`;

// Realistic string of lights: the wire sags in scallops between clips and
// every bulb hangs from it at the right height, with a socket cap, glass body,
// a glossy highlight and a soft coloured glow. Bulbs twinkle in three
// alternating groups, like a real chaser controller.
const WIRE_H = 20;
const SAG = 8;
const wireY = (i, count, scallops) => {
    const u = (((i + 0.5) / count) * scallops) % 1;
    return 2 + SAG * 4 * u * (1 - u);
};

function WirePath({ scallops }) {
    const w = 100 / scallops;
    let d = "M0 2";
    for (let k = 0; k < scallops; k += 1) d += ` Q${(k + 0.5) * w} ${2 + SAG * 2} ${(k + 1) * w} 2`;
    return (
        <svg className="absolute inset-x-0 top-0 w-full" height={WIRE_H} viewBox={`0 0 100 ${WIRE_H}`} preserveAspectRatio="none" aria-hidden="true">
            <path d={d} fill="none" stroke="rgba(20,30,25,.55)" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
        </svg>
    );
}

function Bulb({ index, count, scallops }) {
    const color = `rgb(var(${BULB_COLORS[index % BULB_COLORS.length]}))`;
    const left = ((index + 0.5) / count) * 100;
    return (
        <span className="absolute flex flex-col items-center" style={{ left: `${left}%`, top: wireY(index, count, scallops), transform: "translateX(-50%)" }}>
            <span className="block" style={{ width: 4, height: 4, background: "#2b3a2f", borderRadius: "1px 1px 0 0" }} />
            <span
                className="nx-holi-bulb block"
                style={{
                    width: 6,
                    height: 10,
                    borderRadius: "50% 50% 45% 45% / 35% 35% 65% 65%",
                    background: `radial-gradient(circle at 35% 28%, rgba(255,255,255,.9) 0, rgba(255,255,255,0) 32%), ${color}`,
                    boxShadow: `0 0 7px 2px ${color}`,
                    animationDelay: `${((index % 3) * 0.8).toFixed(2)}s`
                }}
            />
        </span>
    );
}

// A glossy glass bauble on a short string, with a gold cap.
function Ornament({ side, color, lite }) {
    return (
        <span
            className={`${lite ? "" : "nx-holi-ornament "}absolute flex flex-col items-center`}
            style={{ [side]: "max(2px, 1.6%)", top: 6 }}
            data-holiday-ornament={side}
        >
            <span className="block w-px bg-frost/40 h-1.5 sm:h-3.5" />
            <span className="block" style={{ width: 7, height: 4, background: "#D9A82A", borderRadius: "2px 2px 0 0" }} />
            <span
                className="block w-3.5 h-3.5 sm:w-5 sm:h-5"
                style={{
                    borderRadius: "50%",
                    background: `radial-gradient(circle at 32% 28%, rgba(255,255,255,.95) 0, rgba(255,255,255,0) 22%), radial-gradient(circle at 65% 75%, rgba(0,0,0,.28) 0, rgba(0,0,0,0) 55%), ${color}`,
                    boxShadow: "0 2px 6px rgba(0,0,0,.35)"
                }}
            />
        </span>
    );
}

function Glint({ index }) {
    const size = index % 3 === 0 ? 10 : 7;
    return (
        <span
            className="nx-holi-glint block"
            style={{ marginTop: index % 2 === 0 ? 2 : 7, animationDelay: `${(index * 0.31).toFixed(2)}s` }}
        >
            <svg width={size} height={size} viewBox="0 0 24 24" fill={GOLD} aria-hidden="true">
                <path d="M12 0 14.6 9.4 24 12 14.6 14.6 12 24 9.4 14.6 0 12 9.4 9.4Z" />
            </svg>
        </span>
    );
}

// New Year has its own party look (gold, violet and blue): curled streamers
// under the header, balloons at both edges and a party hat on the logo.
const PARTY = [GOLD, "#8B5CF6", "#4F8DF7", "#EC4899"];
const STREAMER_COUNT = 11;

function Streamer({ index }) {
    const tall = index % 2 === 0;
    return (
        <svg
            className="nx-holi-ornament block"
            style={{ animationDelay: `${(index * 0.4).toFixed(1)}s` }}
            width="10"
            height={tall ? 22 : 15}
            viewBox="0 0 10 22"
            preserveAspectRatio="none"
            aria-hidden="true"
        >
            <path d="M5 0C11 3 -1 6 5 9S11 15 5 17s-2 4 0 5" fill="none" stroke={PARTY[index % PARTY.length]} strokeWidth="2" strokeLinecap="round" />
        </svg>
    );
}

function Balloon({ side, color, lite }) {
    return (
        <span
            className={`${lite ? "" : "nx-holi-ornament "}absolute flex flex-col items-center`}
            style={{ [side]: "max(1px, 1.2%)", top: 8 }}
            data-holiday-balloon={side}
        >
            <span
                className="block w-3.5 h-[18px] sm:w-6 sm:h-[30px]"
                style={{
                    borderRadius: "50% 50% 50% 50% / 45% 45% 55% 55%",
                    background: `radial-gradient(circle at 32% 26%, rgba(255,255,255,.9) 0, rgba(255,255,255,0) 26%), ${color}`,
                    boxShadow: "0 2px 6px rgba(0,0,0,.25)"
                }}
            />
            <svg width="8" height="18" viewBox="0 0 8 18" aria-hidden="true">
                <path d="M4 0C7 4 1 8 4 12s1 5 0 6" fill="none" stroke={color} strokeWidth="1" />
            </svg>
        </span>
    );
}

// Shows once per page load, then removes itself. Decorative, so hidden from
// screen readers; it is not information anyone needs.
function Greeting({ mode, year, lite }) {
    const { t } = useLanguage();
    const [show, setShow] = useState(true);

    useEffect(() => {
        const id = setTimeout(() => setShow(false), GREETING_MS + 200);
        return () => clearTimeout(id);
    }, []);

    if (!show) return null;
    const text = mode === "newyear" ? t("holiday.greeting.newyear", { year }) : t("holiday.greeting.christmas");
    return (
        <div className="absolute inset-x-0 top-full mt-5 flex justify-center px-4" aria-hidden="true">
            <span
                className={`${lite ? "" : "nx-holi-greet "}glass-dark block max-w-full truncate whitespace-nowrap rounded-lg px-3 py-1.5 font-display italic text-sm shadow-lg`}
                style={{ color: mode === "newyear" ? "#F4C430" : undefined }}
            >
                {text}
            </span>
        </div>
    );
}

export function HeaderLights({ mode, lite = false }) {
    const { year } = useHoliday();
    const count = lite ? LITE_BULB_COUNT : BULB_COUNT;
    const scallops = lite ? 3 : 4;
    return (
        <>
            <style>{STYLES}</style>
            <div
                className={`pointer-events-none absolute inset-x-0 top-full${lite ? " nx-holi-lite" : ""}`}
                style={{ height: mode === "newyear" ? undefined : WIRE_H + 30 }}
                aria-hidden="true"
                data-holiday-lights={mode}
                data-holiday-lite={lite ? "true" : undefined}
            >
                {mode === "newyear" ? (
                    <>
                        <div className="h-0.5" style={{ background: `linear-gradient(90deg, ${PARTY.join(", ")}, ${GOLD})` }} />
                        <div className="relative" style={{ height: 30 }}>
                            <div className="flex justify-between items-start px-6 sm:px-14">
                                {Array.from({ length: lite ? 7 : STREAMER_COUNT }, (_, i) => (
                                    <span key={i} className="flex items-start gap-1">
                                        <Streamer index={i} />
                                        {i % 2 === 1 && <Glint index={i} />}
                                    </span>
                                ))}
                            </div>
                            <Balloon side="left" color={GOLD} lite={lite} />
                            <Balloon side="right" color="#8B5CF6" lite={lite} />
                        </div>
                    </>
                ) : (
                    <>
                        <div className="relative" style={{ height: WIRE_H + 12 }}>
                            <WirePath scallops={scallops} />
                            {Array.from({ length: count }, (_, i) => (
                                <Bulb key={i} index={i} count={count} scallops={scallops} />
                            ))}
                        </div>
                        <Ornament side="left" color="#C8312B" lite={lite} />
                        <Ornament side="right" color="#1F8A5B" lite={lite} />
                    </>
                )}
            </div>
            <Greeting mode={mode} year={year} lite={lite} />
        </>
    );
}

// Santa hat or party hat on the logo mark. The parent wrapper is `relative`.
export function LogoAccent({ mode, lite = false }) {
    if (mode === "newyear") {
        return (
            <svg
                className="pointer-events-none absolute -top-3 -right-2 block"
                style={{ transform: "rotate(18deg)" }}
                width="20"
                height="22"
                viewBox="0 0 20 22"
                aria-hidden="true"
                data-holiday-party-hat
            >
                <path d="M10 3 18 20H2Z" fill="#8B5CF6" />
                <path d="M7.6 8.2 13.6 11 M5.4 12.8 15.8 17.6" stroke={GOLD} strokeWidth="2.2" />
                <rect x="1" y="18.6" width="18" height="2.6" rx="1.3" fill={GOLD} />
                <circle cx="10" cy="3" r="2.6" fill="#EC4899" />
            </svg>
        );
    }
    return (
        <svg
            className="pointer-events-none absolute -top-3 -left-2.5 block"
            style={{ transform: "rotate(-14deg)" }}
            width="24"
            height="20"
            viewBox="0 0 24 20"
            aria-hidden="true"
            data-holiday-hat
        >
            <defs>
                <linearGradient id="nx-hat-red" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#E0463E" />
                    <stop offset="1" stopColor="#9E1F1A" />
                </linearGradient>
                <radialGradient id="nx-hat-fur" cx="0.4" cy="0.35" r="0.8">
                    <stop offset="0" stopColor="#FFFFFF" />
                    <stop offset="1" stopColor="#DCE3EC" />
                </radialGradient>
            </defs>
            <path d="M3.5 14C4.5 6 10 1.5 16.5 4c2.2.9 3.6 2.2 4.4 3.6 1 1.8.9 4.3.9 6.4Z" fill="url(#nx-hat-red)" />
            <path d="M8 12.5C8.5 8 11 5.5 14.5 5" stroke="#F7766E" strokeWidth="1" fill="none" opacity=".55" strokeLinecap="round" />
            <rect x="1.2" y="12.6" width="21.6" height="5.4" rx="2.7" fill="url(#nx-hat-fur)" />
            <circle cx="6" cy="15.3" r=".9" fill="#C9D3DF" opacity=".7" />
            <circle cx="12" cy="16.2" r=".9" fill="#C9D3DF" opacity=".7" />
            <circle cx="18" cy="15.3" r=".9" fill="#C9D3DF" opacity=".7" />
            <circle cx="21" cy="7.2" r="3" fill="url(#nx-hat-fur)" />
        </svg>
    );
}

