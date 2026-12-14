import { error } from "@sveltejs/kit"
import * as marketplace from "$lib/server/marketplace.js"

export const load = async ({ locals }) => {
	if (!locals.userId) error(404);
	const { decks, requests } = await marketplace.getAuthorDecks(locals.userId);
	return {
		pageTitle: "Author dashboard",
		decks,
		requests
	};
}
