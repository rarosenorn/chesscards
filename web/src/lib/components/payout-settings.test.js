import { describe, it, expect, vi } from "vitest"
import { mount, unmount, tick } from "svelte"

vi.mock("$app/forms", () => ({ enhance: () => {} }));

const { default: PayoutSettings } = await import("./PayoutSettings.svelte");

const base = { email: null, name: null, currency: null, pendingEmail: null, owedCents: 0, minimumCents: 1000,
	balanceFrom: "2026-12-01T00:00:00.000Z", balanceTo: "2026-12-15T13:00:00.000Z", payouts: [] };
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
		details: () => [...target.querySelectorAll("tr.details td")].map(squash),
		form: () => target.querySelector("form"),
		input: () => target.querySelector("input[name=payout-email]"),
		name: () => target.querySelector("input[name=payout-name]"),
		currency: () => target.querySelector("select[name=payout-currency]"),
		close: () => { unmount(app); target.remove(); }
	};
};

describe("payouts tab", () => {
	it("no payout details: the form, the account email offered, earnings kept until one is added", async () => {
		const view = await open({ owedCents: 1234 });
		expect(view.summary()).toEqual(["$12.34", "Dec 1 - Dec 15, 2026"]);
		expect(view.history()).toEqual([["No payouts yet"]]);
		expect(view.text()).toContain("Until you add your payout details, your earnings are kept for you.");
		expect([view.input().value, view.name().value, view.currency().value]).toEqual(["me@example.com", "", ""]);
		expect(view.target.querySelector(".form-row .row-link")).toBe(null);
		view.close();
	});

	it("saved details: what is owed, the payouts made, the details in a row with Edit", async () => {
		const view = await open({ ...saved, owedCents: 1234, payouts: [
			{ id: "b", month: "November 2026", monthKey: "2026-11", amountCents: 1100, salesCents: 1700, refundsCents: 600, paidAt: null },
			{ id: "a", month: "October 2026", monthKey: "2026-10", amountCents: 2500, salesCents: 2500, refundsCents: 0, paidAt: "2026-11-01T09:00:00Z" }
		] });
		expect(view.summary()).toEqual(["$12.34", "Dec 1 - Dec 15, 2026"]);
		expect(view.history()).toEqual([
			["-", "November 2026", "$17.00", "-$6.00", "$11.00", "Being paid"],
			["Nov 1, 2026", "October 2026", "$25.00", "$0.00", "$25.00", "Paid"]
		]);
		expect([...view.target.querySelectorAll("tr.payout td.negative")].map(cell => cell.textContent)).toEqual(["-$6.00"]);
		expect(view.target.querySelector("a.month").getAttribute("href")).toBe("/author/sales?period=2026-11");
		expect(view.details()).toEqual(["pay@example.com", "Ann Lee", "EUR", "Edit"]);
		expect(view.form()).toBe(null);
		view.target.querySelector("tr.details button").click();
		await tick();
		expect([view.input().value, view.name().value, view.currency().value]).toEqual(["pay@example.com", "Ann Lee", "EUR"]);
		view.target.querySelector(".form-row .row-link").click();
		await tick();
		expect(view.form()).toBe(null);
		view.close();
	});

	it("a rolled-over balance runs from its oldest sale, across a year; refunds can leave it below zero", async () => {
		let view = await open({ ...saved, owedCents: 640, balanceFrom: "2026-10-03T14:00:00.000Z" });
		expect(view.summary()).toEqual(["$6.40", "Oct 3 - Dec 15, 2026"]);
		view.close();
		view = await open({ ...saved, owedCents: -600, balanceFrom: "2025-11-20T09:00:00.000Z", balanceTo: "2026-01-05T10:00:00.000Z" });
		expect(view.summary()).toEqual(["-$6.00", "Nov 20, 2025 - Jan 5, 2026"]);
		expect(view.target.querySelector("tr.summary td").className).toContain("negative");
		view.close();
	});

	it("a new email waiting for its link, and a refused change with the form open", async () => {
		const view = await open({ ...saved, pendingEmail: "new@example.com" },
			{ failed: "payout", errors: ["That doesn't look like an email address"] });
		expect(view.text()).toContain("Check me@example.com for a link to confirm new@example.com");
		expect(view.text()).toContain("That doesn't look like an email address");
		expect(view.form()).toBeTruthy();
		view.close();
	});
});
