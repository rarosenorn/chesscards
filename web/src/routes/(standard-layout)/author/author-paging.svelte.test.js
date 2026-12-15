import { describe, it, expect, vi } from "vitest"
import { mount, unmount, tick, flushSync } from "svelte"

vi.mock("$app/forms", () => ({ enhance: () => {} }));
vi.mock("$app/navigation", () => ({ goto: async () => {} }));

const { default: SalesPage } = await import("./sales/+page.svelte");
const { default: PayoutSettings } = await import("$lib/components/PayoutSettings.svelte");

const month = (key, name) => ({ kind: "month", key, name, previous: null, next: null, month: key, year: key.slice(0, 4) });
const sales = count => Array.from({ length: count }, (_, i) => ({
	kind: "sale", id: `s${i}`, deckName: "Alpha", slug: "alpha", refunded: false, country: "US",
	at: new Date(Date.UTC(2026, 10, 1, 0, count - i)).toISOString(),
	priceCents: 1000, taxCents: 0, taxRate: 0, feeCents: 50, shareCents: 712
}));
const squash = node => node.textContent.replace(/\s+/g, " ").trim();
const open = (Component, props) => {
	const target = document.createElement("div");
	document.body.append(target);
	const app = mount(Component, { target, props });
	flushSync();
	return {
		target,
		rows: selector => target.querySelectorAll(selector).length,
		more: () => target.querySelector("tr.more"),
		close: () => { unmount(app); target.remove(); }
	};
};

describe("long lists, a page at a time", () => {
	it("sales: a hundred, Show more for the next hundred, totals of them all; another month starts at a hundred again", async () => {
		const props = $state({ data: { period: month("2026-11", "November 2026"), deck: null, paidDecks: [], sales: sales(230) } });
		const view = open(SalesPage, props);
		expect(view.rows("tr.sale")).toBe(100);
		expect(squash(view.more())).toBe("Show more (100 of 230)");
		expect(squash(view.target.querySelector("tr.total td:last-child"))).toBe("$1637.60");
		view.more().querySelector("button").click();
		await tick();
		expect(view.rows("tr.sale")).toBe(200);
		view.more().querySelector("button").click();
		await tick();
		expect(view.rows("tr.sale")).toBe(230);
		expect(view.more()).toBeNull();
		props.data = { ...props.data, period: month("2026-10", "October 2026"), sales: sales(150) };
		await tick();
		expect(view.rows("tr.sale")).toBe(100);
		expect(squash(view.more())).toBe("Show more (100 of 150)");
		view.close();
	});

	it("payouts: the latest twelve, then twelve older at a time", async () => {
		const payouts = Array.from({ length: 15 }, (_, i) => ({
			id: `p${i}`, monthKey: "2026-01", periodFrom: "2026-01-01", periodTo: "2026-01-31",
			amountCents: 1000, salesCents: 1000, refundsCents: 0, paidAt: "2026-02-01T10:00:00Z"
		}));
		const view = open(PayoutSettings, { accountEmail: "me@example.com", form: null, payouts: {
			email: null, name: null, currency: null, pendingEmail: null, owedCents: 0, owedSalesCents: 0, owedRefundsCents: 0,
			minimumCents: 1000, balanceFrom: "2026-12-01T00:00:00.000Z", balanceTo: "2026-12-31T00:00:00.000Z", payouts
		} });
		expect(view.rows("tr.payout")).toBe(12);
		expect(squash(view.more())).toBe("Show older payouts");
		view.more().querySelector("button").click();
		await tick();
		expect(view.rows("tr.payout")).toBe(15);
		expect(view.more()).toBeNull();
		view.close();
	});
});
