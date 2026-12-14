import { error, fail } from "@sveltejs/kit"
import * as decks from "$lib/server/decks.js"
import * as marketplace from "$lib/server/marketplace.js"
import { sideHasContent } from "$lib/card-utils.js"

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// the marketplace deck that a deck of the user's own is on the marketplace as
const listingOf = async (userId, deckId) => userId && (await marketplace.getListingForDeck(userId, deckId))?.id;

// asked from the deck's Settings, as Request upload: the changes are to the
// page of the marketplace deck it is on the marketplace as
export const load = async ({ locals, params }) => {
	const own = locals.userId && await decks.getDeck(locals.userId, params.id);
	const listingId = own && !own.isMarketplace && await listingOf(locals.userId, params.id);
	const deck = listingId && await marketplace.getDeckForChanges(locals.userId, listingId);
	if (!deck) error(404);
	const changes = await marketplace.getChangeRequest(deck.id);
	return {
		pageTitle: `Request changes: ${deck.name}`,
		deckName: own.name,
		deck,
		cards: await marketplace.getDeckCards(deck.id),
		// asking again starts from the changes waiting
		pending: changes?.status === "pending" ? changes : null
	};
}

export const actions = {
	requestChanges: async ({ request, locals, params }) => {
		const data = await request.formData();

		const name = data.get("name")?.toString().trim();
		if (!name || name.length < 4 || name.length > 100) {
			return fail(400, { errors: ["Name must be between 4 and 100 characters"] });
		}

		let description;
		try {
			description = JSON.parse(data.get("description"));
		} catch {
			return fail(400, { errors: ["Invalid description"] });
		}
		if (!Array.isArray(description) || !sideHasContent(description)) {
			return fail(400, { errors: ["A description is required"] });
		}

		let previewCardIds;
		try {
			previewCardIds = JSON.parse(data.get("previewCardIds") ?? "[]");
		} catch {
			return fail(400, { errors: ["Invalid sample card selection"] });
		}
		if (!Array.isArray(previewCardIds) || !previewCardIds.every(id => typeof id === "string" && uuidPattern.test(id))) {
			return fail(400, { errors: ["Invalid sample card selection"] });
		}

		const image = data.get("image");
		const hasImage = image instanceof File && image.size > 0;
		if (hasImage && !["image/jpeg", "image/png", "image/webp"].includes(image.type)) {
			return fail(400, { errors: ["Image must be jpeg, png or webp"] });
		}
		if (hasImage && image.size > 2 * 1024 * 1024) {
			return fail(400, { errors: ["Image must be smaller than 2MB"] });
		}

		let requested;
		try {
			const listingId = await listingOf(locals.userId, params.id);
			requested = listingId && await marketplace.requestChanges(locals.userId, listingId, {
				name,
				description,
				image: hasImage ? Buffer.from(await image.arrayBuffer()) : null,
				imageType: hasImage ? image.type : null,
				keepPendingImage: data.get("keepPendingImage") === "true",
				previewCardIds
			});
		} catch (err) {
			// only a refusal is the author's to read: a database error or a
			// bug goes to the log
			if (!err.refusal) throw err;
			return fail(400, { errors: [err.message] });
		}
		if (!requested) error(404);
	}
}
