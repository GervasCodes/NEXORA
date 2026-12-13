import { useId } from "react";
import { useTheme } from "../context/ThemeContext";
import { useLanguage } from "../context/LanguageContext";
import { PALETTES, DEFAULT_PALETTE } from "../utils/palettes";

// Mode (system / light / dark) + colour palette. Choices apply instantly, which is the live preview;
// the whole app re-themes as you tap. onModeChange lets Account also save the mode to the profile.
const MODES = ["system", "light", "dark"];

export default function ThemePicker({ onModeChange, className = "" }) {
    const { theme, setTheme, palette = DEFAULT_PALETTE, setPalette } = useTheme();
    const { t } = useLanguage();
    const uid = useId();
    const modeId = `${uid}-mode`;
    const paletteId = `${uid}-palette`;

    const chooseMode = (mode) => {
        setTheme(mode);
        onModeChange?.(mode);
    };

    return (
        <div className={`space-y-4 ${className}`}>
            <div>
                <p id={modeId} className="text-sm mb-1">{t("theme.mode.label")}</p>
                <div role="radiogroup" aria-labelledby={modeId} className="flex gap-2">
                    {MODES.map((mode) => (
                        <button
                            key={mode}
                            type="button"
                            role="radio"
                            aria-checked={theme === mode}
                            onClick={() => chooseMode(mode)}
                            className={`flex-1 min-h-[44px] text-sm px-3 py-2 rounded-md border transition-colors focus-ring ${
                                theme === mode ? "bg-ink text-paper border-ink" : "border-line hover:border-ink"
                            }`}
                        >
                            {t(`theme.${mode}`)}
                        </button>
                    ))}
                </div>
            </div>

            <div>
                <p id={paletteId} className="text-sm mb-1">{t("theme.palette.label")}</p>
                <div role="radiogroup" aria-labelledby={paletteId} className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {PALETTES.map(({ key, labelKey, swatch }) => (
                        <button
                            key={key}
                            type="button"
                            role="radio"
                            aria-checked={palette === key}
                            onClick={() => setPalette?.(key)}
                            className={`min-h-[44px] flex items-center gap-2 text-sm px-3 py-2 rounded-md border text-left transition-colors focus-ring ${
                                palette === key ? "border-ink ring-2 ring-ink/30" : "border-line hover:border-ink"
                            }`}
                        >
                            <span className="flex shrink-0 -space-x-1" aria-hidden="true">
                                {swatch.map((hex) => (
                                    <span key={hex} className="w-4 h-4 rounded-full border border-ink/20" style={{ backgroundColor: hex }} />
                                ))}
                            </span>
                            <span className="truncate">{t(labelKey)}</span>
                        </button>
                    ))}
                </div>
                <p className="text-xs text-ash mt-2">{t("theme.palette.hint")}</p>
            </div>
        </div>
    );
}
