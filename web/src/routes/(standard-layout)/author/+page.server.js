import { fail } from "@sveltejs/kit"
import * as marketplace from "$lib/server/marketplace.js"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const actions = {
	onSale: async ({ request, locals }) => {
		const data = await request.formData();
		const deckId = data.get("deckId")?.toString() ?? "";
		const onSale = data.get("on-sale") === "true";
		if (!locals.userId || !UUID.test(deckId) || !await marketplace.setOnSale(locals.userId, deckId, onSale)) {
			return fail(404, { errors: ["No such deck of yours on the marketplace"] });
		}
	}
}
