import * as marketplace from "$lib/server/marketplace.js"
import { isFree } from "$lib/money.js"
import { rangeOf } from "$lib/author-sales.js"

// the sales of a range of days, of every paid deck or one
export const load = async ({ locals, url, parent }) => {
	const { decks } = await parent();
	// the paid decks, the only ones with sales; any other deck asked for is
	// all of them
	const paidDecks = decks.filter(deck => !isFree(deck.price)).map(({ id, name }) => ({ id, name }));
	const deck = paidDecks.find(paid => paid.id === url.searchParams.get("deck"))?.id ?? null;
	const { from, to, ...range } = rangeOf(url.searchParams, new Date());
	const [sales, firstSaleDay] = await Promise.all([
		marketplace.getAuthorSales(locals.userId, from, to, deck),
		marketplace.getAuthorFirstSaleDay(locals.userId)
	]);
	return { sales, range, firstSaleDay, deck, paidDecks };
}
