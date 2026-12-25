import { fail } from "@sveltejs/kit"
import * as payouts from "$lib/server/payouts.js"

// the same page with no paid deck: empty, the details ready to be filled in
export const load = async ({ locals }) => ({
	payouts: { ...await payouts.getPayoutDetails(locals.userId), ...await payouts.getEarnings(locals.userId) }
})

export const actions = {
	payoutDetails: async ({ request, locals }) => {
		if (!locals.userId) return fail(403, { failed: "payout", errors: ["Log in to save your payout details"] });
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
