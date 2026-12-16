// The author's Sales tab and its CSV: which days, and what each sale and
// refund comes to.

// days as the payouts count them, UTC
const DAY = /^20\d\d-\d\d-\d\d$/;
const dayKey = date => date.toISOString().slice(0, 10);
const utc = (year, month, day) => new Date(Date.UTC(year, month, day));
const dayOf = text => {
	if (!DAY.test(text ?? "")) return null;
	const date = new Date(`${text}T00:00:00Z`);
	return dayKey(date) === text ? date : null;
}

const PRESETS = {
	"month-to-date": "Month to date",
	"previous-month": "Previous month",
	"year-to-date": "Year to date",
	"previous-year": "Previous year",
	"all-time": "All time"
};

// ?range=<preset>, or ?from=&to= (both days included, either order, cut at
// today); Month to date for anything else. to is the day after toDay. All
// time shows its days from since, the day sales could start, and asks for
// every sale.
const rangeOf = (params, now, since = null) => {
	const today = utc(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
	const year = today.getUTCFullYear(), month = today.getUTCMonth();
	const spans = {
		"month-to-date": [utc(year, month, 1), today],
		"previous-month": [utc(year, month - 1, 1), utc(year, month, 0)],
		"year-to-date": [utc(year, 0, 1), today],
		"previous-year": [utc(year - 1, 0, 1), utc(year - 1, 11, 31)],
		"all-time": [dayOf(since), dayOf(since) && today]
	};
	const ends = [dayOf(params.get("from")), dayOf(params.get("to"))].sort((a, b) => a - b);
	const own = !params.has("range") && ends[0] && ends[1] && ends[0] <= today;
	const preset = own ? null : Object.hasOwn(spans, params.get("range")) ? params.get("range") : "month-to-date";
	const [first, last] = own ? [ends[0], ends[1] < today ? ends[1] : today] : spans[preset];
	return {
		preset,
		fromDay: first && dayKey(first),
		toDay: last && dayKey(last),
		today: dayKey(today),
		key: preset ?? `${dayKey(first)}_${dayKey(last)}`,
		from: preset === "all-time" ? null : first,
		to: preset === "all-time" ? null : utc(last.getUTCFullYear(), last.getUTCMonth(), last.getUTCDate() + 1)
	};
}

const rangeQuery = ({ preset, fromDay, toDay }) => preset ? `range=${preset}` : `from=${fromDay}&to=${toDay}`;

const shortDay = (day, withYear) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US",
	{ month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });
const rangeDays = ({ fromDay, toDay }) => !fromDay ? ""
	: fromDay === toDay ? shortDay(fromDay, true)
	: `${shortDay(fromDay, fromDay.slice(0, 4) !== toDay.slice(0, 4))} - ${shortDay(toDay, true)}`;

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

export { PRESETS, dayOf, rangeOf, rangeQuery, rangeDays, saleRows }
