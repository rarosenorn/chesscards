import { error } from "@sveltejs/kit"
import * as payouts from "$lib/server/payouts.js"
import { amount, csvResponse } from "$lib/server/csv.js"

const HEADER = ["Paid", "Period from", "Period to", "Author share (USD)", "Refunds (USD)", "Net (USD)"];

// The Payouts tab's history as a CSV, every payout
export const GET = async ({ locals }) => {
	if (!locals.userId) error(404);
	const history = await payouts.getPayoutHistory(locals.userId);
	return csvResponse([HEADER, ...history.map(payout => [
		payout.paidAt ? new Date(payout.paidAt).toISOString().slice(0, 10) : "Processing",
		payout.periodFrom,
		payout.periodTo,
		amount(payout.salesCents),
		amount(-payout.refundsCents),
		amount(payout.amountCents)
	])], "chesscards-payouts.csv");
}
