import { describe, it, expect, vi, beforeEach } from "vitest"

const stripe = vi.hoisted(() => ({ session: null }));
vi.mock("stripe", () => ({ default: class { checkout = { sessions: { retrieve: async () => stripe.session } } } }));
vi.mock("./pool.js", () => ({ pool: { query: async () => ({ rowCount: 1, rows: [] }) } }));
vi.mock("./marketplace.js", () => ({ recordPaidPurchase: vi.fn(async () => "recorded"), getDeckForSale: vi.fn() }));
vi.mock("./decks.js", () => ({ removeTaken: vi.fn() }));
vi.mock("./mail.js", () => ({ sendMail: vi.fn(), supportEmail: () => "support@example.com" }));
const marketplace = await import("./marketplace.js");
const { fulfillCheckout } = await import("./payments.js");

const sessionWith = ({ country, taxes, amountTax }) => ({
	id: "cs_1", status: "complete", payment_status: "paid", currency: "usd", amount_total: 1000, created: 1797000000,
	metadata: { userId: "u", marketplaceDeckId: "d", termsVersion: "t" },
	customer_details: country === undefined ? null : { address: { country } },
	total_details: { amount_tax: amountTax, breakdown: { taxes } },
	payment_intent: { id: "pi_1", latest_charge: { refunded: false, balance_transaction: null } }
});
const recorded = () => marketplace.recordPaidPurchase.mock.lastCall[0];

describe("a checkout recorded", () => {
	beforeEach(() => marketplace.recordPaidPurchase.mockClear());

	it("keeps the buyer's country and the VAT rate charged", async () => {
		stripe.session = sessionWith({ country: "DE", amountTax: 160, taxes: [{ amount: 160, rate: { percentage: 19, effective_percentage: 19 } }] });
		await fulfillCheckout("cs_1");
		expect(recorded()).toMatchObject({ country: "DE", taxCents: 160, taxRate: 19 });
	})

	it("adds up taxes charged together, and has 0% where none was", async () => {
		stripe.session = sessionWith({ country: "US", amountTax: 80, taxes: [
			{ amount: 60, rate: { percentage: 6, effective_percentage: 6 } }, { amount: 20, rate: { percentage: 2, effective_percentage: 2 } }
		] });
		await fulfillCheckout("cs_1");
		expect(recorded()).toMatchObject({ country: "US", taxRate: 8 });
		stripe.session = sessionWith({ country: "US", amountTax: 0, taxes: [] });
		await fulfillCheckout("cs_1");
		expect(recorded()).toMatchObject({ taxCents: 0, taxRate: 0 });
	})

	it("counts the rate charged, not the statutory rate of a place we don't collect in", async () => {
		stripe.session = sessionWith({ country: "US", amountTax: 0, taxes: [{ amount: 0, rate: { percentage: 6, effective_percentage: 0 } }] });
		await fulfillCheckout("cs_1");
		expect(recorded()).toMatchObject({ taxCents: 0, taxRate: 0 });
	})

	it("leaves out what Stripe didn't give", async () => {
		stripe.session = sessionWith({ amountTax: 160, taxes: [] });
		await fulfillCheckout("cs_1");
		expect(recorded()).toMatchObject({ country: null, taxCents: 160, taxRate: null });
	})
})
