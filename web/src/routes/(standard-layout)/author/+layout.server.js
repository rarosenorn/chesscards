import { error } from "@sveltejs/kit"
import * as marketplace from "$lib/server/marketplace.js"
import { dayOf } from "$lib/server/fsrs-optimizer.js"

export const load = async ({ locals, cookies }) => {
	if (!locals.userId) error(404);
	const { decks, requests } = await marketplace.getAuthorDecks(locals.userId);
	return {
		pageTitle: "Author dashboard",
		decks,
		requests,
		timeZone: dayOf({ locals, cookies }).timeZone
	};
}
