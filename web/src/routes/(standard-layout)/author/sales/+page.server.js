import * as marketplace from "$lib/server/marketplace.js"
import { isFree } from "$lib/money.js"

// months and years as the payouts count them, UTC
const PERIOD = /^(20\d\d)(?:-(0[1-9]|1[0-2]))?$/;
const monthStart = (year, month) => new Date(Date.UTC(year, month, 1));
const monthKey = date => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;

// The sales of a month, a year or all time, of every paid deck or one: this
// month's unless the url asks for more. A month or year to come is this one.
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

export const load = async ({ locals, url, parent }) => {
	const { decks } = await parent();
	// the paid decks, the only ones with sales; any other deck asked for is
	// all of them
	const paidDecks = decks.filter(deck => !isFree(deck.price)).map(({ id, name }) => ({ id, name }));
	const deck = paidDecks.find(paid => paid.id === url.searchParams.get("deck"))?.id ?? null;
	const { from, to, ...period } = periodOf(url.searchParams.get("period"), new Date());
	return {
		sales: await marketplace.getAuthorSales(locals.userId, from, to, deck),
		period,
		deck,
		paidDecks
	};
}
