export function chartSummary(points) {
    const total = points.reduce((sum, p) => sum + p.value, 0);
    let peak = 0;
    points.forEach((p, i) => { if (p.value > points[peak].value) peak = i; });
    return { total, average: total / points.length, max: points[peak].value, peak };
}

// Text cells that a spreadsheet would run as a formula (a store name starting
// with "=", say) are prefixed so they stay text.
const cell = (value) => {
    let text = String(value ?? "");
    if (typeof value !== "number" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const toCsv = (rows) => rows.map((row) => row.map(cell).join(",")).join("\r\n");
