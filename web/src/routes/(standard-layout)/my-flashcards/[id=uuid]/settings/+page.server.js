import { fail, redirect } from "@sveltejs/kit"
import { createEmptyCard } from "ts-fsrs"
import * as decks from "$lib/server/decks.js"
import * as marketplace from "$lib/server/marketplace.js"
import * as zod from "$lib/zod-schemas.js"
import { settingActions } from "$lib/server/deck-settings.js"
import { storedParameters } from "$lib/server/fsrs-optimizer.js"

export const load = async ({ locals, params, parent }) => {
	// a marketplace deck taken, or a deck inside one, has nothing here but how
	// it is studied: the deck's name, cards and listing are its author's
	const { deck } = await parent();
	const own = deck.isMarketplace ? null : await decks.getOwnListing(locals.userId, params.id);
	const listing = own && await marketplace.getListingForDeck(locals.userId, params.id);

	return {
		pageTitle: "Deck settings",
		uploadRequest: own && await marketplace.getUploadRequestForDeck(locals.userId, params.id),
		// with the changes to its page asked for, waiting or turned down
		listing: listing && { ...listing, changes: await marketplace.getChangeRequest(listing.id) },
		// a marketplace deck taken inside it keeps it off the marketplace
		holdsTaken: own?.holdsTaken ?? false,
		// what the intervals under the desired retention are worked out with
		fsrsParameters: await storedParameters(locals.userId)
	}
}

export const actions = {
	// every card under the deck, the marketplace decks taken inside it too;
	// the reset is scoped to the user by its joins
	reset: async ({ params, locals }) => {
		const cards = await decks.reset(locals.userId, params.id, Object.values(createEmptyCard()));

		return { cards };
	},
	// each of the deck's settings, and its Overwrite in subdecks; on a
	// marketplace deck taken, the studier's own
	...settingActions(({ params, locals }, name, value, overwrite) =>
		decks.saveSetting(locals.userId, params.id, name, value, { inside: overwrite })),
	restoreAuthorSettings: async ({ params, locals }) => ({ restored: await decks.restoreAuthorSettings(locals.userId, params.id) }),
	// a deck of the user's own goes with everything inside it; a marketplace
	// deck taken leaves their library
	delete: async ({ params, locals }) => {
		if (!await decks.remove(locals.userId, params.id)) await decks.removeTaken(locals.userId, params.id);
		redirect(303, "/my-flashcards");
	},
	rename: async ({ params, request, locals }) => {
		const data = await request.formData();
		const result = zod.deck.safeParse(data.get("name"));
		if (!result.success) {
			return fail(400, { name: data.get("name"), errors: result.error.flatten().formErrors });
		}
		try {
			await decks.rename(locals.userId, params.id, result.data);
		} catch (err) {
			if (err.code === "23505") {
				return fail(409, {
					name: data.get("name"),
					errors: ["There is already a deck with this name there"]
				})
			}
			throw err;
		}
	}
}
