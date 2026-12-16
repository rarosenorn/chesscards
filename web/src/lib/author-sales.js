// The author's Sales tab and its CSV: which period, and what each sale and
// refund comes to.

// months and years as the payouts count them, UTC
const PERIOD = /^(20\d\d)(?:-(0[1-9]|1[0-2]))?$/;
const monthStart = (year, month) => new Date(Date.UTC(year, month, 1));
const monthKey = date => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;

// A month ("2026-11"), a year ("2026") or all time ("all"); this month for
// anything else, and a month or year to come is this one. from and to bound
// it (none for all time); year and month are the ones chosen (null for all
// time, and month null for a whole year); thisMonth is where months stop.
const periodOf = (asked, now) => {
	const thisMonth = monthStart(now.getUTCFullYear(), now.getUTCMonth());
	const thisYear = now.getUTCFullYear();
	const today = { thisMonth: monthKey(thisMonth) };
	if (asked === "all") return { kind: "all", key: "all", from: null, to: null, year: null, month: null, ...today };
	const match = PERIOD.exec(asked ?? "");
	if (match && !match[2]) {
		const year = Math.min(Number(match[1]), thisYear);
		return { kind: "year", key: String(year), from: monthStart(year, 0), to: monthStart(year + 1, 0),
			year: String(year), month: null, ...today };
	}
	const askedStart = match && monthStart(Number(match[1]), Number(match[2]) - 1);
	const from = askedStart && askedStart < thisMonth ? askedStart : thisMonth;
	const to = monthStart(from.getUTCFullYear(), from.getUTCMonth() + 1);
	return { kind: "month", key: monthKey(from), from, to,
		year: String(from.getUTCFullYear()), month: monthKey(from), ...today };
}

// the years to choose from: the first with a sale, or the one asked for if
// earlier, up to this one
const yearsOf = (period, firstSaleYear) => {
	const last = Number(period.thisMonth.slice(0, 4));
	const first = Math.min(firstSaleYear ?? last, Number(period.year ?? last), last);
	return Array.from({ length: last - first + 1 }, (_, i) => String(first + i));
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
		cut: known ? sign * (sale.priceCents - (sale.taxCents ?? 0) - sale.shareCents) - fee : null
	};
});

export { periodOf, yearsOf, saleRows }
