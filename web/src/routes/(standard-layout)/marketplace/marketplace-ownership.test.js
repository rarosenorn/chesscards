import { describe, it, expect, vi } from "vitest"
import { mount, unmount, tick } from "svelte"

const page = vi.hoisted(() => ({ url: new URL("http://localhost/marketplace/deck"), form: null, data: {} }));
vi.mock("$app/state", () => ({ page }));
vi.mock("$app/forms", () => ({ deserialize: JSON.parse }));
vi.mock("$app/navigation", () => ({ invalidateAll: async () => {}, goto: async () => {} }));
const modals = vi.hoisted(() => ({ confirmModal: vi.fn() }));
vi.mock("$lib/modals.svelte.js", () => modals);

const { default: DeckPage } = await import("./[slug]/+page@.svelte");

let form = null;

const mpDeck = (price, isAuthor = false, onSale = true, takenDownReason = null, removed = false) => ({ id: "d", slug: "deck", name: "Deck", description: [], author: "A", theme: "openings", cardCount: 3, price, isAuthor, onSale, takenDownReason, removed, reviewCount: 0, recommendCount: 0 });

const open = async (ownership, price = "10.00", isAuthor = false, onSale = true, { takenDownReason = null, isAdmin = false, removed = false, unrefunded = [] } = {}) => {
	const target = document.createElement("div");
	document.body.append(target);
	const user = isAdmin ? { isAdmin: true } : undefined;
	const data = { mpDeck: mpDeck(price, isAuthor, onSale, takenDownReason, removed), ownership, user, contents: [], reviews: [], previewCards: [{ id: "c1", front: [], back: [], card_type: "basic" }], isAdmin, unrefunded };
	const app = mount(DeckPage, { target, props: { data, form } });
	await tick();
	const buttons = [...target.querySelectorAll(".buy-row button")];
	return {
		target,
		buttons: buttons.map(b => [b.textContent.trim(), b.disabled]),
		badge: !!target.querySelector(".buy-row .owned"),
		guarantee: !!target.querySelector(".buy-row .guarantee"),
		note: target.querySelector(".buy-row .taken-down")?.textContent.trim() ?? null,
		notes: [...target.querySelectorAll(".buy-row .taken-down")].map(note => note.textContent.trim()),
		reason: target.querySelector(".buy-row input[name=reason]"),
		close: () => { unmount(app); target.remove(); }
	};
};

describe("the marketplace deck's buy button", () => {
	it("not owned: buy (with the guarantee) or get, no badge", async () => {
		const paid = await open({ owned: false, inLibrary: false });
		expect([paid.buttons, paid.badge]).toEqual([[["Buy for $10.00", false]], false]);
		expect(paid.guarantee).toBe(true);
		paid.close();
		const free = await open({ owned: false, inLibrary: false }, "0.00");
		expect([free.buttons, free.badge, free.guarantee]).toEqual([[["Get for free", false]], false, false]);
		free.close();
	});

	it("owned and in My flashcards: the price, greyed, beside the badge", async () => {
		const paid = await open({ owned: true, inLibrary: true });
		expect([paid.buttons, paid.badge, paid.guarantee]).toEqual([[["Buy for $10.00", true]], true, false]);
		paid.close();
		const free = await open({ owned: true, inLibrary: true }, "0.00");
		expect([free.buttons, free.badge]).toEqual([[["Get for free", true]], true]);
		free.close();
	});

	it("owned, not in My flashcards: Get below the greyed price", async () => {
		const view = await open({ owned: true, inLibrary: false });
		expect([view.buttons, view.badge, view.guarantee]).toEqual([[["Buy for $10.00", true], ["Get", false]], true, false]);
		view.close();
	});

	it("the author sees what anyone who has the deck sees: no way to run it from here", async () => {
		const onSale = await open({ owned: true, inLibrary: true }, "10.00", true);
		expect([onSale.buttons, onSale.badge]).toEqual([[["Buy for $10.00", true]], true]);
		onSale.close();
		const offSale = await open({ owned: true, inLibrary: false }, "10.00", true, false);
		expect(offSale.buttons).toEqual([["Buy for $10.00", true], ["Get", false]]);
		offSale.close();
	});

	it("taken down: the admin sees why and restores it; the author's page says why, not this one", async () => {
		const admin = await open({ owned: false, inLibrary: false }, "10.00", false, true, { takenDownReason: "copied from a book", isAdmin: true });
		expect([admin.buttons, admin.note]).toEqual([[["Buy for $10.00", false], ["Restore", false], ["Remove for everyone", false]], "Taken down by Chesscards: copied from a book"]);
		admin.close();
	});

	it("an admin can take a deck down or remove it for everyone, with a reason", async () => {
		const admin = await open({ owned: false, inLibrary: false }, "10.00", false, true, { isAdmin: true });
		expect([admin.buttons.slice(-2), admin.reason?.required]).toEqual([[["Take down", false], ["Remove for everyone", false]], true]);
		admin.close();
		const buyer = await open({ owned: false, inLibrary: false });
		expect(buyer.reason).toBe(null);
		buyer.close();
	});

	it("Remove for everyone asks first, and only once there is a reason", async () => {
		const admin = await open({ owned: false, inLibrary: false }, "10.00", false, true, { isAdmin: true });
		const remove = [...admin.target.querySelectorAll(".buy-row button")].find(b => b.textContent.trim() === "Remove for everyone");
		const submit = vi.spyOn(remove.form, "requestSubmit").mockImplementation(() => {});
		remove.click();
		await tick();
		expect([modals.confirmModal.mock.calls.length, submit.mock.calls.length]).toEqual([0, 0]);

		admin.reason.value = "copied from a book";
		modals.confirmModal.mockResolvedValueOnce(false);
		remove.click();
		await tick();
		expect(modals.confirmModal).toHaveBeenCalledWith(expect.objectContaining({ title: "Remove for everyone", confirmLabel: "Remove", danger: true }));
		expect(submit).not.toHaveBeenCalled();

		modals.confirmModal.mockResolvedValueOnce(true);
		remove.click();
		await tick();
		await tick();
		expect(submit).toHaveBeenCalledWith(remove);
		expect(remove.getAttribute("formaction")).toBe("/marketplace/deck?/removeForEveryone");
		admin.close();
	});

	it("Remove for everyone on a free deck asks without speaking of refunds", async () => {
		const admin = await open({ owned: false, inLibrary: false }, "0.00", false, true, { isAdmin: true });
		const remove = [...admin.target.querySelectorAll(".buy-row button")].find(b => b.textContent.trim() === "Remove for everyone");
		vi.spyOn(remove.form, "requestSubmit").mockImplementation(() => {});
		admin.reason.value = "copied from a book";
		modals.confirmModal.mockResolvedValueOnce(false);
		remove.click();
		await tick();
		expect(modals.confirmModal.mock.lastCall[0].message).toBe(`"Deck" leaves every library for good.`);
		admin.close();
	});

	it("removed: the admin sees why and whose refunds failed, to try again; no restoring it", async () => {
		const admin = await open({ owned: false, inLibrary: false }, "10.00", false, false, {
			takenDownReason: "copied from a book", removed: true, isAdmin: true,
			unrefunded: [{ id: "p1", email: "b@x", priceCents: 1000 }, { id: "p2", email: null, priceCents: 1000 }]
		});
		expect([admin.buttons, admin.notes, admin.reason]).toEqual([
			[["Buy for $10.00", false], ["Try the refunds again", false]],
			["Removed for everyone by Chesscards: copied from a book", "Not refunded: b@x ($10.00), deleted account ($10.00)"],
			null
		]);
		admin.close();
		const done = await open({ owned: false, inLibrary: false }, "10.00", false, false, { takenDownReason: "copied from a book", removed: true, isAdmin: true });
		expect([done.buttons, done.notes]).toEqual([[["Buy for $10.00", false]], ["Removed for everyone by Chesscards: copied from a book"]]);
		done.close();
	});
});

describe("the marketplace deck page's tabs", () => {
	const tab = (target, text) => [...target.querySelectorAll(".tabs button")].find(b => b.textContent.trim() === text);

	it("opens on Overview; Sample cards swaps in the sample cards on the same page", async () => {
		const view = await open({ owned: false, inLibrary: false });
		expect([tab(view.target, "Overview").classList.contains("active"), view.target.querySelectorAll(".tabs a").length]).toEqual([true, 0]);
		expect(view.target.querySelector(".no-preview")).toBe(null);
		tab(view.target, "Sample cards").click();
		await tick();
		expect(tab(view.target, "Sample cards").classList.contains("active")).toBe(true);
		expect(view.target.querySelectorAll(".tabs button.active").length).toBe(1);
		tab(view.target, "Overview").click();
		await tick();
		expect(tab(view.target, "Overview").classList.contains("active")).toBe(true);
		view.close();
	});

	it("?view=sample-cards opens on Sample cards", async () => {
		page.url = new URL("http://localhost/marketplace/deck?view=sample-cards");
		const view = await open({ owned: false, inLibrary: false });
		expect(tab(view.target, "Sample cards").classList.contains("active")).toBe(true);
		view.close();
		page.url = new URL("http://localhost/marketplace/deck");
	});

	it("the buy and admin forms post to the deck's page", async () => {
		const view = await open({ owned: false, inLibrary: false }, "10.00", false, true, { isAdmin: true });
		expect([...view.target.querySelectorAll(".buy-row form")].map(f => f.getAttribute("action")))
			.toEqual(["/marketplace/deck?/getDeck", "/marketplace/deck?/takeDown"]);
		view.close();
	});
});
