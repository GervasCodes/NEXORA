const holidayThemeService = require("./holidayTheme.service");

// Public (no login): the storefront asks this on load to decide whether to draw
// the Christmas / New Year theme. A minute of browser/CDN caching keeps it
// cheap; the cost is that turning the theme off can take up to a minute to
// reach visitors who already loaded the page.
exports.getPublic = async (req, res) => {
    try {
        const data = await holidayThemeService.getPublicStatus();
        // Short cache while the celebration clock is in play, so the
        // serverTime a visitor receives is at most a few seconds old.
        res.set("Cache-Control", data.celebration ? "public, max-age=5" : "public, max-age=60");
        return res.json({ success: true, data });
    } catch (error) {
        // Decorative feature: the storefront treats any failure as "off".
        return res.status(503).json({ success: false, message: "Holiday theme status is temporarily unavailable." });
    }
};
