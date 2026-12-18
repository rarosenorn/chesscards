import { redirect } from "@sveltejs/kit"
import * as payments from "$lib/server/payments.js"
import { getRecentPurchase } from "$lib/server/marketplace.js"
import { trackEvent, visitorFrom } from "$lib/server/analytics.js"

export const GET = async ({ url, locals, request }) => {
	const sessionId = url.searchParams.get("session_id");
	if (locals.userId && sessionId) {
		try {
			await payments.fulfillCheckout(sessionId, locals.userId);
		} catch (err) {
			// Stripe's notification records it instead
			console.error("fulfilling on return failed", err);
		}
		const purchase = await getRecentPurchase(sessionId, locals.userId).catch(() => null);
		if (purchase) {
			trackEvent("purchase", { deck: purchase.slug, revenue: purchase.price_cents / 100, currency: purchase.currency.toUpperCase() },
				visitorFrom(request.headers, `/marketplace/${purchase.slug}`));
		}
	}
	redirect(303, "/my-flashcards");
}
