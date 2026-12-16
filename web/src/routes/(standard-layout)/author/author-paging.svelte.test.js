import { describe, it, expect, vi } from "vitest"
import { mount, unmount, tick, flushSync } from "svelte"

vi.mock("$app/forms", () => ({ enhance: () => {} }));
vi.mock("$app/navigation", () => ({ goto: async () => {} }));

const { default: SalesPage } = await import("./sales/+page.svelte");
const { default: PayoutSettings } = await import("$lib/components/PayoutSettings.svelte");

const month = key => ({ preset: null, fromDay: `${key}-01`, toDay: `${key}-28`, today: "2026-12-14", key });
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
		more: () => target.querySelector(".more"),
		close: () => { unmount(app); target.remove(); }
	};
};

describe("long lists, a page at a time", () => {
	it("sales: twenty-five a page, numbered under the totals of them all; another month back on the first page", async () => {
		const props = $state({ data: { range: month("2026-11"), since: null, deck: null, paidDecks: [{ id: "d", name: "Alpha" }], sales: sales(60) } });
		const view = open(SalesPage, props);
		const pager = () => [...view.target.querySelectorAll(".pager button, .pager .gap")].map(squash).join(" ");
		const press = async label => {
			[...view.target.querySelectorAll(".pager button")].find(button => squash(button) === label).click();
			await tick();
		};
		const disabled = () => [...view.target.querySelectorAll(".pager button:disabled")].map(squash);
		const current = () => squash(view.target.querySelector('.pager [aria-current="page"]'));
		expect([view.rows("tr.sale"), pager(), current(), disabled()]).toEqual([25, "Previous 1 2 3 Next", "1", ["Previous"]]);
		expect(squash(view.target.querySelector("tr.total td:last-child"))).toBe("$427.20");
		expect(squash(view.target.querySelector("tr.total td"))).toBe("Total, all pages");
		expect(view.target.querySelector(".total-box").compareDocumentPosition(view.target.querySelector(".pager")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		await press("3");
		expect([view.rows("tr.sale"), view.target.querySelector(".filler")?.style.height, current(), disabled()]).toEqual([10, "420px", "3", ["Next"]]);
		await press("Previous");
		expect([view.rows("tr.sale"), view.rows(".filler"), current()]).toEqual([25, 0, "2"]);
		props.data = { ...props.data, range: month("2026-10"), sales: sales(30) };
		await tick();
		expect([view.rows("tr.sale"), pager(), current()]).toEqual([25, "Previous 1 2 Next", "1"]);
		props.data = { ...props.data, sales: sales(20) };
		await tick();
		expect([view.target.querySelector(".pager"), view.rows(".filler"), squash(view.target.querySelector("tr.total td"))]).toEqual([null, 0, "Total"]);
		view.close();
	});

	it("sales: many pages, always four numbers, the first and last pages among them", async () => {
		const view = open(SalesPage, { data: { range: month("2026-11"), since: null, deck: null, paidDecks: [{ id: "d", name: "Alpha" }], sales: sales(300) } });
		const pager = () => [...view.target.querySelectorAll(".pager button, .pager .gap")].map(squash).join(" ");
		const press = async label => {
			[...view.target.querySelectorAll(".pager button")].find(button => squash(button) === label).click();
			await tick();
		};
		expect(pager()).toBe("Previous 1 2 3 … 12 Next");
		await press("3");
		expect(pager()).toBe("Previous 1 2 3 … 12 Next");
		await press("Next");
		expect(pager()).toBe("Previous 1 … 3 4 … 12 Next");
		await press("Next");
		expect(pager()).toBe("Previous 1 … 4 5 … 12 Next");
		await press("12");
		expect(pager()).toBe("Previous 1 … 10 11 12 Next");
		view.close();
	});

	it("payouts: twelve a page, numbered as the sales are, the last page as tall as the others", async () => {
		const payouts = Array.from({ length: 15 }, (_, i) => ({
			id: `p${i}`, monthKey: "2026-01", periodFrom: "2026-01-01", periodTo: "2026-01-31",
			amountCents: 1000, salesCents: 1000, refundsCents: 0, paidAt: "2026-02-01T10:00:00Z"
		}));
		const view = open(PayoutSettings, { accountEmail: "me@example.com", form: null, payouts: {
			email: null, name: null, currency: null, pendingEmail: null, owedCents: 0, owedSalesCents: 0, owedRefundsCents: 0,
			minimumCents: 1000, balanceFrom: "2026-12-01T00:00:00.000Z", balanceTo: "2026-12-31T00:00:00.000Z", payouts
		} });
		const pager = () => [...view.target.querySelectorAll(".pager button, .pager .gap")].map(squash).join(" ");
		const filler = () => view.target.querySelector(".filler")?.style.height ?? "";
		expect([view.rows("tr.payout"), pager(), filler()]).toEqual([12, "Previous 1 2 Next", ""]);
		[...view.target.querySelectorAll(".pager button")].find(button => squash(button) === "2").click();
		await tick();
		expect([view.rows("tr.payout"), filler()]).toEqual([3, "252px"]);
		view.close();
	});
});
