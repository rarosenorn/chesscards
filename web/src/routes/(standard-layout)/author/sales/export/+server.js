import { error } from "@sveltejs/kit"
import * as marketplace from "$lib/server/marketplace.js"
import { isFree } from "$lib/money.js"
import { periodOf, saleRows } from "$lib/author-sales.js"

const HEADER = ["Date", "Type", "Deck", "Price (USD)", "Country", "VAT %", "VAT (USD)", "Processing fee (USD)", "Chesscards share (USD)", "Author share (USD)"];

const amount = cents => cents == null ? "" : (cents / 100).toFixed(2);
// words a spreadsheet would read as a formula stay words
const words = value => /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
// quoted when it must be
const cell = value => {
	const text = String(value);
	return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

// The Sales tab's rows as a CSV, for the period and deck it shows
export const GET = async ({ locals, url }) => {
	if (!locals.userId) error(404);
	const { decks } = await marketplace.getAuthorDecks(locals.userId);
	const deck = decks.find(own => !isFree(own.price) && own.id === url.searchParams.get("deck")) ?? null;
	const { from, to, key } = periodOf(url.searchParams.get("period"), new Date());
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
	const name = `chesscards-sales-${key === "all" ? "all-time" : key}${deck ? `-${deck.slug}` : ""}.csv`;
	// the byte order mark has Excel read it as UTF-8
	return new Response("﻿" + lines.map(line => line.map(cell).join(",")).join("\r\n") + "\r\n", {
		headers: {
			"Content-Type": "text/csv; charset=utf-8",
			"Content-Disposition": `attachment; filename="${name}"`,
			"Cache-Control": "private, no-store"
		}
	});
}
