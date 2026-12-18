import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("$lib/server/payments.js", () => ({ fulfillCheckout: vi.fn(async () => "new") }));
vi.mock("$lib/server/marketplace.js", () => ({ getRecentPurchase: vi.fn() }));
vi.mock("$lib/server/analytics.js", () => ({ trackEvent: vi.fn(), visitorFrom: vi.fn(() => ({ ip: "1.2.3.4" })) }));
const { getRecentPurchase } = await import("$lib/server/marketplace.js");
const { trackEvent } = await import("$lib/server/analytics.js");
const { GET } = await import("./+server.js");

const returnFromStripe = () => GET({
	url: new URL("https://chesscards.io/marketplace/checkout-complete?session_id=cs_1"),
	locals: { userId: "u" },
	request: new Request("https://chesscards.io/marketplace/checkout-complete")
}).catch(redirect => redirect);

describe("the buyer back from Stripe", () => {
	beforeEach(() => trackEvent.mockClear());

	it("counts the purchase with its revenue", async () => {
		getRecentPurchase.mockResolvedValueOnce({ price_cents: 999, currency: "usd", slug: "dragon" });
		const redirect = await returnFromStripe();
		expect(redirect.location).toBe("/my-flashcards");
		expect(getRecentPurchase).toHaveBeenCalledWith("cs_1", "u");
		expect(trackEvent).toHaveBeenCalledWith("purchase", { deck: "dragon", revenue: 9.99, currency: "USD" }, { ip: "1.2.3.4" });
	});

	it("counts nothing for an old or missing purchase, or when the lookup fails", async () => {
		getRecentPurchase.mockResolvedValueOnce(undefined);
		await returnFromStripe();
		getRecentPurchase.mockRejectedValueOnce(new Error("db down"));
		expect((await returnFromStripe()).location).toBe("/my-flashcards");
		expect(trackEvent).not.toHaveBeenCalled();
	});
});
