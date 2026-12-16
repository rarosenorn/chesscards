import { describe, it, expect, vi } from "vitest"
import { mount, unmount, tick } from "svelte"

vi.mock("$app/forms", () => ({ enhance: () => {} }));

const { default: PayoutSettings } = await import("./PayoutSettings.svelte");

const base = { email: null, name: null, currency: null, pendingEmail: null, owedCents: 0, owedSalesCents: 0, owedRefundsCents: 0, minimumCents: 1000,
	balanceFrom: "2026-12-01T00:00:00.000Z", balanceTo: "2026-12-31T00:00:00.000Z", payouts: [] };
const saved = { email: "pay@example.com", name: "Ann Lee", currency: "EUR" };

const open = async (payouts, form = null) => {
	payouts = { ...base, ...payouts };
	const target = document.createElement("div");
	document.body.append(target);
	const app = mount(PayoutSettings, { target, props: { payouts, accountEmail: "me@example.com", form } });
	await tick();
	const squash = node => node.textContent.replace(/\s+/g, " ").trim();
	return {
		target,
		text: () => squash(target),
		summary: () => [...target.querySelectorAll("tr.summary td")].map(squash),
		history: () => [...target.querySelectorAll("tr.payout, tr.empty")].map(row => [...row.children].map(squash)),
		details: () => [...target.querySelectorAll(".field")].map(field => squash(field.lastElementChild)),
		click: async selector => { target.querySelector(selector).click(); await tick(); },
		form: () => target.querySelector("form"),
		input: () => target.querySelector("input[name=payout-email]"),
		name: () => target.querySelector("input[name=payout-name]"),
		currency: () => target.querySelector("select[name=payout-currency]"),
		close: () => { unmount(app); target.remove(); }
	};
};

describe("payouts tab", () => {
	it("no payout details: an Add link for each, Edit beside the title, the account email offered", async () => {
		let view = await open({});
		expect(view.details()).toEqual(["Add payout email", "Add account holder name", "Choose currency"]);
		expect(view.form()).toBe(null);
		view.close();
		view = await open({ owedCents: 1234, owedSalesCents: 1234 });
		expect(view.summary()).toEqual(["2026-12-01 - 2026-12-31", "$12.34", "$0.00", "$12.34"]);
		expect(view.history()).toEqual([["No payouts yet"]]);
		expect(view.text()).toContain("Until you add your payout details, your earnings are kept for you.");
		await view.click(".details-head .row-link");
		expect([view.input().value, view.name().value, view.currency().value]).toEqual(["me@example.com", "", ""]);
		expect(document.activeElement).toBe(view.input());
		expect(view.target.querySelector(".details-head .row-link")).toBe(null);
		await view.click(".form-row .cancel");
		expect(view.form()).toBe(null);
		await view.click(".field:nth-child(2) .add");
		expect(document.activeElement).toBe(view.name());
		await view.click(".form-row .cancel");
		await view.click(".field:nth-child(3) .add");
		expect(document.activeElement).toBe(view.currency());
		view.close();
	});

	it("details partly saved: an Add link for the missing one", async () => {
		const view = await open({ email: "pay@example.com", currency: "EUR" });
		expect(view.details()).toEqual(["pay@example.com", "Add account holder name", "EUR"]);
		view.close();
	});

	it("saved details: what is owed, the payouts made, the details behind Edit", async () => {
		const view = await open({ ...saved, owedCents: 1234, owedSalesCents: 1834, owedRefundsCents: 600, payouts: [
			{ id: "b", month: "November 2026", monthKey: "2026-11", periodFrom: "2026-10-01", periodTo: "2026-11-30", amountCents: 1100, salesCents: 1700, refundsCents: 600, paidAt: null },
			{ id: "a", month: "October 2026", monthKey: "2026-10", periodFrom: "2026-10-01", periodTo: "2026-10-31", amountCents: 2500, salesCents: 2500, refundsCents: 0, paidAt: "2026-11-01T09:00:00Z" }
		] });
		expect(view.summary()).toEqual(["2026-12-01 - 2026-12-31", "$18.34", "-$6.00", "$12.34"]);
		expect(view.history()).toEqual([
			["Processing", "2026-10-01 - 2026-11-30", "$17.00", "-$6.00", "$11.00"],
			["2026-11-01", "2026-10-01 - 2026-10-31", "$25.00", "$0.00", "$25.00"]
		]);
		expect([...view.target.querySelectorAll("tr.payout td.negative")].map(cell => cell.textContent)).toEqual(["-$6.00"]);
		expect([...view.target.querySelectorAll("th")].map(th => th.textContent.trim())).toEqual(["Period", "Author share", "Refunds", "Net", "Paid", "Period", "Author share", "Refunds", "Net"]);
		expect([...view.target.querySelectorAll("a.month")].map(link => link.getAttribute("href"))).toEqual([
			"/author/sales?from=2026-12-01&to=2026-12-31",
			"/author/sales?from=2026-10-01&to=2026-11-30",
			"/author/sales?from=2026-10-01&to=2026-10-31"
		]);
		expect(view.details()).toEqual(["pay@example.com", "Ann Lee", "EUR"]);
		expect(view.form()).toBe(null);
		await view.click(".details-head .row-link");
		expect([view.input().value, view.name().value, view.currency().value]).toEqual(["pay@example.com", "Ann Lee", "EUR"]);
		await view.click(".form-row .cancel");
		expect(view.form()).toBe(null);
		view.close();
	});

	it("a rolled-over balance runs from the month of its oldest sale, across a year; refunds can leave it below zero", async () => {
		let view = await open({ ...saved, owedCents: 640, owedSalesCents: 640, balanceFrom: "2026-10-01T00:00:00.000Z" });
		expect(view.summary()).toEqual(["2026-10-01 - 2026-12-31", "$6.40", "$0.00", "$6.40"]);
		view.close();
		view = await open({ ...saved, owedCents: -600, owedRefundsCents: 600, balanceFrom: "2025-11-01T00:00:00.000Z", balanceTo: "2026-01-31T00:00:00.000Z" });
		expect(view.summary()).toEqual(["2025-11-01 - 2026-01-31", "$0.00", "-$6.00", "-$6.00"]);
		expect([...view.target.querySelectorAll("tr.summary td.negative")].length).toBe(2);
		view.close();
	});

	it("a new email waiting for its link, and a refused change with the form open", async () => {
		const view = await open({ ...saved, pendingEmail: "new@example.com" },
			{ failed: "payout", errors: ["That doesn't look like an email address"] });
		expect(view.text()).toContain("Check me@example.com for a link to confirm new@example.com");
		expect(view.text()).toContain("That doesn't look like an email address");
		expect(view.form()).toBeTruthy();
		await view.click(".form-row .cancel");
		expect(view.form()).toBe(null);
		expect(view.text()).not.toContain("That doesn't look like an email address");
		expect(document.activeElement).toBe(view.target.querySelector(".details-head .row-link"));
		await view.click(".details-head .row-link");
		expect(view.text()).not.toContain("That doesn't look like an email address");
		view.close();
	});

	it("a first email waiting for its link: shown as not confirmed, kept in the form", async () => {
		const view = await open({ name: "Ann Lee", currency: "EUR", pendingEmail: "new@example.com" });
		expect(view.details()).toEqual(["new@example.com (not confirmed yet)", "Ann Lee", "EUR"]);
		await view.click(".details-head .row-link");
		expect(view.input().value).toBe("new@example.com");
		view.close();
	});
});
