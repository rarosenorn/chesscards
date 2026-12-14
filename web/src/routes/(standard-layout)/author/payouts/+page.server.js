import { fail } from "@sveltejs/kit"
import * as payouts from "$lib/server/payouts.js"

export const load = async ({ locals }) => ({
	payouts: await payouts.sellsDecks(locals.userId)
		? { ...await payouts.getPayoutDetails(locals.userId), ...await payouts.getEarnings(locals.userId) }
		: null
})

export const actions = {
	payoutDetails: async ({ request, locals }) => {
		if (!locals.userId || !await payouts.sellsDecks(locals.userId)) return fail(403, { failed: "payout", errors: ["Payouts are for authors of paid marketplace decks"] });
		const data = await request.formData();
		const result = await payouts.savePayoutDetails(locals.user, {
			email: data.get("payout-email"),
			name: data.get("payout-name"),
			currency: data.get("payout-currency")
		});
		if (result !== "saved" && result !== "sent") return fail(400, { failed: "payout", errors: [result] });
		return { saved: "payout" };
	}
}
