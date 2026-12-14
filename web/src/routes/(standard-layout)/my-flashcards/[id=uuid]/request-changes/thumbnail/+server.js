import { error } from "@sveltejs/kit"
import * as marketplace from "$lib/server/marketplace.js"

// the thumbnail the author's changes waiting for review would give the
// marketplace deck their deck is on the marketplace as
export const GET = async ({ params, locals }) => {
	const listing = locals.userId && await marketplace.getListingForDeck(locals.userId, params.id);
	const changes = listing && await marketplace.getChangeRequest(listing.id);
	const image = changes?.status === "pending" && await marketplace.getChangeRequestImage(changes.id);
	if (!image || image.authorId !== locals.userId) error(404);

	return new Response(image.image, {
		headers: { "Content-Type": image.imageType, "Cache-Control": "private, no-cache" }
	});
}
