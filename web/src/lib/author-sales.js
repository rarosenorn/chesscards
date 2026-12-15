// The author's Sales tab and its CSV: which period, and what each sale and
// refund comes to.

// months and years as the payouts count them, UTC
const PERIOD = /^(20\d\d)(?:-(0[1-9]|1[0-2]))?$/;
const monthStart = (year, month) => new Date(Date.UTC(year, month, 1));
const monthKey = date => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;

// A month ("2026-11"), a year ("2026") or all time ("all"); this month for
// anything else, and a month or year to come is this one. from and to bound
// it (none for all time); month and year are where Month and Year go from it.
const periodOf = (asked, now) => {
	const thisMonth = monthStart(now.getUTCFullYear(), now.getUTCMonth());
	const thisYear = now.getUTCFullYear();
	if (asked === "all") {
		return { kind: "all", key: "all", name: "All time", from: null, to: null, previous: null, next: null,
			month: monthKey(thisMonth), year: String(thisYear) };
	}
	const match = PERIOD.exec(asked ?? "");
	if (match && !match[2]) {
		const year = Math.min(Number(match[1]), thisYear);
		return { kind: "year", key: String(year), name: String(year),
			from: monthStart(year, 0), to: monthStart(year + 1, 0),
			previous: String(year - 1), next: year < thisYear ? String(year + 1) : null,
			// the year's last month, or this month in this year
			month: year < thisYear ? `${year}-12` : monthKey(thisMonth), year: String(year) };
	}
	const askedStart = match && monthStart(Number(match[1]), Number(match[2]) - 1);
	const from = askedStart && askedStart < thisMonth ? askedStart : thisMonth;
	const to = monthStart(from.getUTCFullYear(), from.getUTCMonth() + 1);
	return { kind: "month", key: monthKey(from),
		name: from.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }),
		from, to,
		previous: monthKey(monthStart(from.getUTCFullYear(), from.getUTCMonth() - 1)),
		next: from < thisMonth ? monthKey(to) : null,
		month: monthKey(from), year: String(from.getUTCFullYear()) };
}

// Each sale and refund as the table shows it, in cents: a refund takes back
// the price, the VAT and the share; Stripe keeps its fee. The fee, the cut and
// the share are null until Stripe gives the fee.
const saleRows = sales => sales.map(sale => {
	const sign = sale.kind === "refund" ? -1 : 1;
	const fee = sale.kind === "refund" ? 0 : sale.feeCents;
	const known = sale.shareCents != null && fee != null;
	return {
		...sale,
		price: sign * sale.priceCents,
		tax: sign * (sale.taxCents ?? 0),
		fee: known ? fee : null,
		share: known ? sign * sale.shareCents : null,
		cut: known ? sign * (sale.priceCents - (sale.taxCents ?? 0) - sale.shareCents) - fee : null,
		pending: !known && !sale.refunded
	};
});

export { periodOf, saleRows }
