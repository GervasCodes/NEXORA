jest.mock("../../../src/modules/settings/settings.service", () => ({ getAll: jest.fn() }));

const settingsService = require("../../../src/modules/settings/settings.service");
const holidayThemeService = require("../../../src/modules/holidayTheme/holidayTheme.service");

const christmasDay = new Date("2026-12-25T09:00:00Z");

describe("holidayTheme.service", () => {
    const saved = { ...process.env };
    beforeEach(() => {
        jest.clearAllMocks();
        delete process.env.HOLIDAY_THEME_FORCE_OFF;
        delete process.env.HOLIDAY_THEME_TIMEZONE;
        settingsService.getAll.mockResolvedValue({
            holiday_theme_enabled: "true",
            holiday_theme_mode: "auto",
            holiday_theme_start_date: "",
            holiday_theme_end_date: ""
        });
    });
    afterAll(() => { process.env = saved; });

    it("reports christmas on 25 December when switched on", async () => {
        await expect(holidayThemeService.getStatus({ now: christmasDay })).resolves.toMatchObject({
            active: true, mode: "christmas", reason: "season", forcedOff: false, today: "2026-12-25", timezone: "Africa/Dar_es_Salaam"
        });
    });

    it("is off when the admin switch is off", async () => {
        settingsService.getAll.mockResolvedValue({ holiday_theme_enabled: "false", holiday_theme_mode: "auto" });
        await expect(holidayThemeService.getStatus({ now: christmasDay })).resolves.toMatchObject({ active: false, reason: "disabled" });
    });

    it("HOLIDAY_THEME_FORCE_OFF=true wins over the admin switch", async () => {
        process.env.HOLIDAY_THEME_FORCE_OFF = "true";
        await expect(holidayThemeService.getStatus({ now: christmasDay })).resolves.toMatchObject({
            active: false, reason: "forced_off", forcedOff: true
        });
        await expect(holidayThemeService.getPublicStatus({ now: christmasDay })).resolves.toEqual({ active: false, mode: null });
    });

    it("decides 'today' in the platform time zone, not UTC", async () => {
        // 21:30 UTC on 31 Dec is already 1 Jan (New Year) in Dar es Salaam
        const status = await holidayThemeService.getStatus({ now: new Date("2026-12-31T21:30:00Z") });
        expect(status).toMatchObject({ active: true, mode: "newyear", today: "2027-01-01" });
    });

    it("honours HOLIDAY_THEME_TIMEZONE", async () => {
        process.env.HOLIDAY_THEME_TIMEZONE = "UTC";
        // same instant as above, but in UTC it is still 31 Dec, so New Year has not started
        const status = await holidayThemeService.getStatus({ now: new Date("2026-12-31T21:30:00Z") });
        // still 31 Dec in UTC: the countdown day, not New Year itself
        expect(status).toMatchObject({ active: true, today: "2026-12-31", timezone: "UTC" });
        expect(status.celebration).toMatchObject({ phase: "countdown", year: 2027, startsAt: "2027-01-01T00:00:00.000Z" });
    });

    it("public status exposes only { active, mode }", async () => {
        settingsService.getAll.mockResolvedValue({
            holiday_theme_enabled: "true",
            holiday_theme_mode: "auto",
            holiday_theme_start_date: "2026-12-01",
            holiday_theme_end_date: "2027-01-10"
        });
        const pub = await holidayThemeService.getPublicStatus({ now: christmasDay });
        expect(pub).toEqual({ active: true, mode: "christmas" });
        expect(Object.keys(pub).sort()).toEqual(["active", "mode"]);
    });

    it("public status has a null mode when inactive", async () => {
        await expect(holidayThemeService.getPublicStatus({ now: new Date("2026-06-01T09:00:00Z") })).resolves.toEqual({ active: false, mode: null });
    });
    describe("New Year celebration in the public status", () => {
        const at = (iso) => ({ now: new Date(iso) });

        it("adds the celebration block only during the New Year window, with the server clock", async () => {
            const countdown = await holidayThemeService.getPublicStatus(at("2026-12-31T12:00:00Z"));
            expect(countdown).toEqual({
                active: true,
                mode: "newyear",
                celebration: {
                    phase: "countdown", year: 2027, startsAt: "2026-12-31T21:00:00.000Z",
                    serverTime: "2026-12-31T12:00:00.000Z", durationSeconds: 60
                }
            });
            const after = await holidayThemeService.getPublicStatus(at("2027-01-02T08:00:00Z"));
            expect(after.celebration).toMatchObject({ phase: "celebration", year: 2027 });
            const christmas = await holidayThemeService.getPublicStatus(at("2026-12-25T08:00:00Z"));
            expect(christmas.celebration).toBeUndefined();
        });

        it("flips from countdown to celebration exactly at midnight Dar es Salaam", async () => {
            const before = await holidayThemeService.getPublicStatus(at("2026-12-31T20:59:59Z"));
            const exactly = await holidayThemeService.getPublicStatus(at("2026-12-31T21:00:00Z"));
            expect(before.celebration.phase).toBe("countdown");
            expect(exactly.celebration.phase).toBe("celebration");
        });

        it("the celebration switch turns the celebration off but keeps the theme", async () => {
            settingsService.getAll.mockResolvedValue({
                holiday_theme_enabled: "true", holiday_theme_mode: "auto", holiday_celebration_enabled: "false"
            });
            const status = await holidayThemeService.getPublicStatus(at("2027-01-02T08:00:00Z"));
            expect(status).toEqual({ active: true, mode: "newyear" });
        });

        it("HOLIDAY_THEME_FORCE_OFF=true stops the celebration too", async () => {
            process.env.HOLIDAY_THEME_FORCE_OFF = "true";
            await expect(holidayThemeService.getPublicStatus(at("2027-01-02T08:00:00Z"))).resolves.toEqual({ active: false, mode: null });
        });

        it("the admin status explains the celebration state", async () => {
            const status = await holidayThemeService.getStatus(at("2026-12-31T12:00:00Z"));
            expect(status).toMatchObject({ celebrationEnabled: true, celebration: { phase: "countdown" } });
        });
    });
});
