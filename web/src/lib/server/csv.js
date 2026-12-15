// dollars from cents, blank when there is no amount
const amount = cents => cents == null ? "" : (cents / 100).toFixed(2);
// words a spreadsheet would read as a formula stay words
const words = value => /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
// quoted when it must be
const cell = value => {
	const text = String(value);
	return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

// rows as a CSV file to download; the byte order mark has Excel read it as
// UTF-8
const csvResponse = (lines, name) => new Response("﻿" + lines.map(line => line.map(cell).join(",")).join("\r\n") + "\r\n", {
	headers: {
		"Content-Type": "text/csv; charset=utf-8",
		"Content-Disposition": `attachment; filename="${name}"`,
		"Cache-Control": "private, no-store"
	}
});

export { amount, words, csvResponse }
