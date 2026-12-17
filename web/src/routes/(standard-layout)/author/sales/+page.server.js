import * as marketplace from "$lib/server/marketplace.js"
import { isFree } from "$lib/money.js"
import { rangeOf } from "$lib/author-sales.js"

// the sales of a range of days, of every paid deck or one
export const load = async ({ locals, url, parent }) => {
	const { decks } = await parent();
	// the paid decks, the only ones with sales; any other deck asked for is
	// all of them
	const paid = decks.filter(deck => !isFree(deck.price));
	const deck = paid.find(one => one.id === url.searchParams.get("deck"))?.id ?? null;
	// the first day a sale could be made, of the deck or of any
	const since = paid.filter(one => !deck || one.id === deck).map(one => one.listedDay).sort()[0] ?? null;
	// the last preset picked opens the tab next time; days of one's own don't
	const remembered = locals.user?.salesRange;
	const { from, to, ...range } = rangeOf(url.searchParams, new Date(), since, remembered);
	if (range.preset && range.preset === url.searchParams.get("range") && range.preset !== remembered) {
		await marketplace.rememberSalesRange(locals.userId, range.preset);
	}
	const sales = paid.length ? await marketplace.getAuthorSales(locals.userId, from, to, deck) : [];
	return { sales, range, since, deck, paidDecks: paid.map(({ id, name }) => ({ id, name })) };
}
