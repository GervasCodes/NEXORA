/* Applies the stored light/dark mode and colour palette BEFORE the first paint, so a visitor who
   chose Dark or a palette never sees a flash of the default look. Plain external script: an inline
   one would be blocked by the CSP (see docs/FRONTEND_CSP.md). Keep the storage keys and the valid
   values in sync with src/context/ThemeContext.jsx and src/utils/palettes.js (a test checks this). */
(function () {
    "use strict";
    var PALETTES = ["ocean", "savanna", "forest", "sunset", "contrast"];
    var root = document.documentElement;
    var mode = "system";
    var palette = "default";
    try {
        var m = localStorage.getItem("nexora_theme");
        if (m === "light" || m === "dark" || m === "system") mode = m;
        var p = localStorage.getItem("nexora_palette");
        if (PALETTES.indexOf(p) !== -1) palette = p;
    } catch (e) { /* storage blocked: fall back to system + default */ }

    var dark = mode === "dark";
    if (mode === "system") {
        try { dark = !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches); } catch (e) { dark = false; }
    }
    if (dark) root.classList.add("dark");
    root.setAttribute("data-theme-mode", dark ? "dark" : "light");
    if (palette !== "default") root.setAttribute("data-palette", palette);
})();
