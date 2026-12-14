import * as marketplace from "$lib/server/marketplace.js"

// a month as the payouts count them, UTC
const MONTH = /^(20\d\d)-(0[1-9]|1[0-2])$/;
const monthStart = (year, month) => new Date(Date.UTC(year, month, 1));
const key = date => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;

// one month's sales, this month's unless the url asks for an earlier one
export const load = async ({ locals, url }) => {
	const now = new Date();
	const thisMonth = monthStart(now.getUTCFullYear(), now.getUTCMonth());
	const asked = MONTH.exec(url.searchParams.get("month") ?? "");
	const askedStart = asked && monthStart(Number(asked[1]), Number(asked[2]) - 1);
	const from = askedStart && askedStart < thisMonth ? askedStart : thisMonth;
	const to = monthStart(from.getUTCFullYear(), from.getUTCMonth() + 1);
	return {
		sales: await marketplace.getAuthorSales(locals.userId, from, to),
		month: {
			name: from.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }),
			previous: key(monthStart(from.getUTCFullYear(), from.getUTCMonth() - 1)),
			next: from < thisMonth ? key(to) : null
		}
	};
}
