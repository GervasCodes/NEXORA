// Phase 0: admin card for the storefront holiday theme (Christmas + New Year).
// It was a known gap: the backend has long accepted holiday_theme_enabled /
// _mode / _start_date / _end_date and returns `holiday_theme_status`, but the
// settings page had no controls, so an admin could not switch the theme on
// (it is OFF by default unless HOLIDAY_THEME_DEFAULT=on is set).
//
// Controlled component: AdminSettings.jsx owns the state and sends these four
// values with its normal "Save settings" request, so the optimistic-concurrency
// check, audit trail and history all apply as for every other setting.

import { useHoliday } from "../../context/HolidayContext";

export const HOLIDAY_MODE_OPTIONS = [
    { value: "auto", label: "Automatic (follow the calendar)" },
    { value: "christmas", label: "Christmas" },
    { value: "newyear", label: "New Year" }
];

// Why the theme is on or off today. Keys match resolveHolidayTheme() in
// backend/src/utils/holidayTheme.js.
export const HOLIDAY_REASON_TEXT = {
    forced_off: "Switched off by the server (HOLIDAY_THEME_FORCE_OFF is true in the environment). This overrides everything on this page; set it to false in the Render environment to allow the theme.",
    disabled: "The on/off switch below is off.",
    before_window: "Today is before the start date.",
    after_window: "Today is after the end date.",
    outside_season: "Automatic mode only runs 1-30 December (Christmas) and 1-10 January (New Year), and today is outside both. Choose Christmas or New Year manually to show it at other times.",
    manual: "Showing the mode you chose.",
    season: "Automatic mode is following the calendar."
};

// What the New Year celebration does today (status.celebration.phase from the server).
const CELEBRATION_TEXT = {
    countdown: "New Year celebration: showing the countdown to midnight.",
    celebration: "New Year celebration: will play once per device (1-10 January)."
};

const MODE_LABEL = { christmas: "Christmas", newyear: "New Year" };

export default function HolidayThemeSettings({
    enabled,
    onEnabledChange,
    mode,
    onModeChange,
    startDate,
    onStartDateChange,
    endDate,
    onEndDateChange,
    celebrationEnabled = true,
    onCelebrationEnabledChange,
    status
}) {
    // Phase 2: replays the New Year celebration in THIS browser only (nobody
    // else sees it, and it is not recorded as "already played").
    const { previewCelebration } = useHoliday();
    const celebration = status?.celebration;
    const reason = status ? HOLIDAY_REASON_TEXT[status.reason] || status.reason : null;
    const rangeInvalid = Boolean(startDate && endDate && endDate < startDate);

    return (
        <div className="border-t border-line pt-5 space-y-4" data-testid="holiday-theme-settings">
            <div className="flex items-start justify-between gap-4">
                <div>
                    <p className="text-xs text-ash block mb-1">Holiday theme</p>
                    <p className="text-xs text-ash">
                        Festive decorations on the storefront (header lights, snow or sparkles). Visitors can turn
                        them off themselves. Visitors on Data Saver or with reduced motion see a light static
                        version instead of the animation.
                    </p>
                </div>
                <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    aria-label="Holiday theme on or off"
                    onClick={() => onEnabledChange(!enabled)}
                    className={`shrink-0 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                        enabled ? "bg-teal/10 border-teal text-teal" : "bg-paper border-line text-ash"
                    }`}
                >
                    {enabled ? "Enabled" : "Disabled"}
                </button>
            </div>

            <div>
                <label htmlFor="holidayMode" className="text-xs text-ash block mb-1">Mode</label>
                <select
                    id="holidayMode"
                    value={mode}
                    onChange={(e) => onModeChange(e.target.value)}
                    className="w-full border border-line rounded-md px-3 py-2 text-sm focus-ring bg-white"
                >
                    {HOLIDAY_MODE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                    <label htmlFor="holidayStart" className="text-xs text-ash block mb-1">Start date (optional)</label>
                    <input
                        id="holidayStart"
                        type="date"
                        value={startDate}
                        onChange={(e) => onStartDateChange(e.target.value)}
                        className="w-full border border-line rounded-md px-3 py-2 text-sm focus-ring"
                    />
                </div>
                <div>
                    <label htmlFor="holidayEnd" className="text-xs text-ash block mb-1">End date (optional)</label>
                    <input
                        id="holidayEnd"
                        type="date"
                        value={endDate}
                        min={startDate || undefined}
                        onChange={(e) => onEndDateChange(e.target.value)}
                        aria-invalid={rangeInvalid}
                        className="w-full border border-line rounded-md px-3 py-2 text-sm focus-ring"
                    />
                </div>
            </div>
            {rangeInvalid && (
                <p role="alert" className="text-coral text-xs -mt-2">The end date can't be before the start date.</p>
            )}
            <p className="text-xs text-ash -mt-2">
                Leave a date blank for no limit on that side. Dates use the platform time zone, so the theme changes
                over at midnight in Tanzania.
            </p>

            <div className="flex items-start justify-between gap-4" data-testid="holiday-celebration-settings">
                <div>
                    <p className="text-xs text-ash block mb-1">New Year celebration</p>
                    <p className="text-xs text-ash">
                        A countdown banner on 31 December, then a 60-second full-screen fireworks greeting at midnight
                        (Tanzania time) on 1 January, shown once per device and year. It needs the holiday theme to be
                        on, and it never plays for visitors on Data Saver or reduced motion (they get a static
                        greeting). HOLIDAY_THEME_FORCE_OFF=true stops it too.
                    </p>
                </div>
                <button
                    type="button"
                    role="switch"
                    aria-checked={celebrationEnabled}
                    aria-label="New Year celebration on or off"
                    onClick={() => onCelebrationEnabledChange?.(!celebrationEnabled)}
                    className={`shrink-0 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                        celebrationEnabled ? "bg-teal/10 border-teal text-teal" : "bg-paper border-line text-ash"
                    }`}
                >
                    {celebrationEnabled ? "Enabled" : "Disabled"}
                </button>
            </div>
            <div>
                <button
                    type="button"
                    onClick={previewCelebration}
                    className="px-3 py-2 rounded-md text-xs font-medium border border-line bg-paper hover:border-teal hover:text-teal focus-ring"
                >
                    Preview the celebration
                </button>
                <p className="text-xs text-ash mt-1">
                    Plays the full celebration now, only in your browser, whatever the date or switches. Close it with
                    Skip or Esc. If your device uses reduced motion you will see the static greeting instead.
                </p>
            </div>

            {status && (
                <div className="border border-line rounded-md p-3 bg-paper" data-testid="holiday-theme-status">
                    <p className="text-xs text-ash font-medium mb-2">Right now on the storefront</p>
                    <p className="text-sm font-medium mb-1">
                        {status.active ? `On: ${MODE_LABEL[status.mode] || status.mode}` : "Off"}
                    </p>
                    {reason && (
                        <p className={`text-xs ${status.reason === "forced_off" ? "text-coral" : "text-ash"}`}>{reason}</p>
                    )}
                    {celebration && (
                        <p className="text-xs text-ash mt-1" data-testid="holiday-celebration-status">
                            {CELEBRATION_TEXT[celebration.phase] || "New Year celebration: not scheduled today."}
                            {status.celebrationEnabled === false && " (The celebration switch above is off.)"}
                        </p>
                    )}
                    <p className="text-[11px] text-ash mt-2">
                        Today in {status.timezone}: {status.today}. Status as of the last save or page load; if you
                        just changed the switch, save first.
                    </p>
                </div>
            )}
        </div>
    );
}
