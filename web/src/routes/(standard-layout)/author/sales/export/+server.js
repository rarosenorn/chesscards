import { error } from "@sveltejs/kit"
import * as marketplace from "$lib/server/marketplace.js"
import { isFree } from "$lib/money.js"
import { rangeOf, saleRows } from "$lib/author-sales.js"
import { amount, words, csvResponse } from "$lib/server/csv.js"

const HEADER = ["Date", "Type", "Deck", "Price (USD)", "Country", "VAT %", "VAT (USD)", "Processing fee (USD)", "Chesscards share (USD)", "Author share (USD)"];

// The Sales tab's rows as a CSV, for the period and deck it shows
export const GET = async ({ locals, url }) => {
	if (!locals.userId) error(404);
	const { decks } = await marketplace.getAuthorDecks(locals.userId);
	const deck = decks.find(own => !isFree(own.price) && own.id === url.searchParams.get("deck")) ?? null;
	const { from, to, preset, fromDay, toDay } = rangeOf(url.searchParams, new Date());
	const rows = saleRows(await marketplace.getAuthorSales(locals.userId, from, to, deck?.id ?? null));
	const lines = [HEADER, ...rows.map(row => [
		new Date(row.at).toISOString().slice(0, 10),
		row.kind === "refund" ? "Refund" : "Sale",
		words(row.deckName),
		amount(row.price),
		words(row.country ?? ""),
		row.taxRate == null ? "" : Number(row.taxRate.toFixed(2)),
		amount(row.tax),
		amount(row.fee),
		amount(row.cut),
		amount(row.share)
	])];
	const name = `chesscards-sales-${preset === "all-time" ? "all-time" : `${fromDay}-to-${toDay}`}${deck ? `-${deck.slug}` : ""}.csv`;
	return csvResponse(lines, name);
}
