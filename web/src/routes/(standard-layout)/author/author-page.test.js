import { describe, it, expect, vi, beforeEach } from "vitest"
import { mount, unmount, tick } from "svelte"

vi.mock("$app/forms", () => ({ enhance: () => {} }));
const marketplace = vi.hoisted(() => ({
	getAuthorDecks: vi.fn(), getAuthorSales: vi.fn(), setOnSale: vi.fn(),
	requestChanges: vi.fn(), getDeckForChanges: vi.fn(), getChangeRequest: vi.fn(), getDeckCards: vi.fn(), getListingForDeck: vi.fn()
}));
vi.mock("$lib/server/marketplace.js", () => marketplace);
const payouts = vi.hoisted(() => ({ sellsDecks: vi.fn(), getPayoutDetails: vi.fn(), getEarnings: vi.fn(), savePayoutDetails: vi.fn() }));
vi.mock("$lib/server/payouts.js", () => payouts);
vi.mock("$lib/server/decks.js", () => ({ getDeck: vi.fn() }));

const { default: DecksPage } = await import("./+page.svelte");
const { default: SalesPage } = await import("./sales/+page.svelte");
const { default: PayoutsPage } = await import("./payouts/+page.svelte");
const { actions } = await import("./+page.server.js");
const payoutsServer = await import("./payouts/+page.server.js");
const layout = await import("./+layout.server.js");
const salesServer = await import("./sales/+page.server.js");
const changes = await import("../my-flashcards/[id=uuid]/request-changes/+page.server.js");

const DECK = "11111111-1111-4111-8111-111111111111";
const deck = fields => ({
	id: DECK, slug: "alpha", name: "Alpha", price: "10.00", onSale: true, takenDownReason: null, deckId: "own",
	sales: 4, refunds: 1, earnedCents: 1800, reviewCount: 2, recommendCount: 1, changes: undefined, ...fields
});
const payout = { email: null, name: null, currency: null, pendingEmail: null, owedCents: 0, payouts: [] };
const squash = el => el.textContent.replace(/\s+/g, " ").trim();

const mountPage = async (Page, data, form = null) => {
	const target = document.createElement("div");
	document.body.append(target);
	const app = mount(Page, { target, props: { data: { decks: [], requests: [], user: { email: "me@example.com" }, ...data }, form } });
	await tick();
	return { target, text: () => target.textContent.replace(/\s+/g, " "), close: () => { unmount(app); target.remove(); } };
};

const openDecks = async (data = {}, form = null) => {
	const view = await mountPage(DecksPage, data, form);
	const section = paid => view.target.querySelectorAll("section")[paid ? 0 : 1];
	const rows = () => [...view.target.querySelectorAll("tr.deck")];
	return {
		...view,
		headings: () => [...view.target.querySelectorAll("section h3")].map(squash),
		columns: paid => [...section(paid).querySelectorAll("th")].map(squash),
		cells: paid => [...section(paid).querySelectorAll("tr.deck")].map(row => [...row.children].slice(0, -1).map(squash)),
		totals: paid => squash(section(paid).querySelector(".totals")),
		notes: () => [...view.target.querySelectorAll("tr.note")].map(squash),
		menuItems: () => {
			const menu = view.target.querySelector(".context-menu");
			return menu && [...menu.querySelectorAll("[role=menuitem]")].map(el => ({ text: squash(el), href: el.getAttribute("href") }));
		},
		menu: async i => {
			rows()[i].querySelector(".wheel").click();
			await tick();
			const menu = view.target.querySelector(".context-menu");
			return menu && [...menu.querySelectorAll("[role=menuitem]")].map(el => ({ text: squash(el), href: el.getAttribute("href") }));
		},
		rightClick: async i => {
			rows()[i].dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 40, clientY: 60 }));
			await tick();
		}
	};
};

const FREE = "22222222-2222-4222-8222-222222222222";
const free = fields => deck({ id: FREE, slug: "beta", name: "Beta", price: "0.00", sales: 6, refunds: 0, earnedCents: 0, reviewCount: 0, recommendCount: 0, ...fields });

describe("Author dashboard: Decks", () => {
	it("nothing on the marketplace: both tables, empty, under totals of nothing", async () => {
		const view = await openDecks();
		expect(view.headings()).toEqual(["Paid decks", "Free decks"]);
		expect(view.columns(true)).toEqual(["Deck", "Status", "Price", "Sales", "Earned", "Reviews", ""]);
		expect(view.columns(false)).toEqual(["Deck", "Status", "Downloads", "Reviews", ""]);
		expect([view.cells(true), view.cells(false)]).toEqual([[], []]);
		expect([view.totals(true), view.totals(false)]).toEqual(["Total sales: 0 Total earned: $0.00", "Total downloads: 0"]);
		view.close();
	});

	it("a paid deck on sale: a row of its numbers in the paid table, and a menu with Take off sale and Request changes", async () => {
		const view = await openDecks({ decks: [deck()] });
		expect(view.cells(true)).toEqual([["Alpha", "On sale", "$10.00", "4 (1 refunded)", "$18.00", "1 (50%)"]]);
		expect(view.cells(false)).toEqual([]);
		expect(view.target.querySelector("tr.deck a").getAttribute("href")).toBe("/marketplace/alpha");
		expect(await view.menu(0)).toEqual([
			{ text: "Take off sale", href: null },
			{ text: "Request changes", href: `/author/${DECK}/changes` }
		]);
		view.close();
	});

	it("a free deck: in the free table, its downloads", async () => {
		const view = await openDecks({ decks: [free({ onSale: false })] });
		expect(view.cells(true)).toEqual([]);
		expect(view.cells(false)).toEqual([["Beta", "Off sale", "6", ""]]);
		expect((await view.menu(0))[0].text).toBe("Put back on sale");
		view.close();
	});

	it("each table's totals over its own decks, under it", async () => {
		const view = await openDecks({ decks: [deck(), deck({ id: "33333333-3333-4333-8333-333333333333", slug: "gamma", name: "Gamma", sales: 2, refunds: 0, earnedCents: 900 }), free()] });
		expect(view.totals(true)).toBe("Total sales: 6 (1 refunded) Total earned: $27.00");
		expect(view.totals(false)).toBe("Total downloads: 6");
		expect(view.target.querySelectorAll(".table-box + .totals").length).toBe(2);
		view.close();
	});

	it("a right-click on the row opens the same menu, at the pointer", async () => {
		const view = await openDecks({ decks: [deck()] });
		await view.rightClick(0);
		expect(view.menuItems().map(item => item.text)).toEqual(["Take off sale", "Request changes"]);
		const menu = view.target.querySelector(".context-menu");
		expect([menu.style.left, menu.style.top]).toEqual(["40px", "60px"]);
		view.close();
	});

	it("the menu closes on Escape, a press outside it, or a second press of the wheel", async () => {
		const view = await openDecks({ decks: [deck()] });
		const isOpen = () => view.target.querySelector("[role=menu]") != null;
		await view.menu(0);
		window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
		await tick();
		expect(isOpen()).toBe(false);
		await view.menu(0);
		view.target.querySelector("[role=menu]").dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
		await tick();
		expect(isOpen()).toBe(true);
		document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
		await tick();
		expect(isOpen()).toBe(false);
		await view.menu(0);
		await view.menu(0);
		expect(isOpen()).toBe(false);
		view.close();
	});

	it("taken down: why, under the row, and no way to put it back on sale", async () => {
		const view = await openDecks({ decks: [deck({ takenDownReason: "copied from a book" })] });
		expect(view.cells(true)[0][1]).toBe("Taken down");
		expect(view.notes()).toEqual(["Taken down by Chesscards: copied from a book"]);
		expect((await view.menu(0)).map(item => item.text)).toEqual(["Request changes"]);
		view.close();
	});

	it("changes waiting for review, or rejected with the reason", async () => {
		const waiting = await openDecks({ decks: [deck({ changes: { status: "pending", parts: ["name", "thumbnail", "sample cards"] } })] });
		expect(waiting.notes()).toEqual(["Changes to the name, thumbnail and sample cards are waiting for review."]);
		waiting.close();
		const rejected = await openDecks({ decks: [free({ changes: { status: "rejected", parts: ["description"], rejectionReason: "too short" } })] });
		expect(rejected.notes()).toEqual(['Changes to the description were rejected: "too short"']);
		expect(rejected.target.querySelector("tr.note td").getAttribute("colspan")).toBe("5");
		rejected.close();
	});

	it("upload requests waiting or rejected, each in its table by price, with no menu", async () => {
		const view = await openDecks({ requests: [
			{ id: "r1", deckId: "d1", name: "Waiting", price: "5.00", status: "pending" },
			{ id: "r2", deckId: "d2", name: "Turned down", price: "0.00", status: "rejected", rejectionReason: "empty" }
		] });
		expect(view.cells(true)).toEqual([["Waiting", "Upload in review", "$5.00", "", "", ""]]);
		expect(view.cells(false)).toEqual([["Turned down", "Upload rejected", "", ""]]);
		expect(view.notes()).toEqual(['Rejected: "empty"']);
		expect(view.target.querySelector(".wheel")).toBe(null);
		await view.rightClick(0);
		expect(view.menuItems()).toBe(null);
		view.close();
	});
});

const NOVEMBER = { name: "November 2026", previous: "2026-10", next: "2026-12" };

describe("Author dashboard: Sales", () => {
	it("no sales in the month: the table, empty, under totals of nothing", async () => {
		const view = await mountPage(SalesPage, { decks: [deck()], sales: [], month: NOVEMBER });
		expect([...view.target.querySelectorAll("th")].map(squash)).toEqual(["Date", "Deck", "Price", "Your share", "Refunded"]);
		expect(view.target.querySelectorAll("tr.sale").length).toBe(0);
		expect(squash(view.target.querySelector(".totals"))).toBe("Total sales: 0 Total earned: $0.00");
		view.close();
	});

	it("the month's sales: date, deck, price, the author's share, refunded; its totals under them", async () => {
		const view = await mountPage(SalesPage, { decks: [deck()], month: NOVEMBER, sales: [
			{ id: "s1", createdAt: "2026-11-03T10:00:00Z", deckName: "Alpha", slug: "alpha", priceCents: 1000, shareCents: 600, refunded: true },
			{ id: "s2", createdAt: "2026-11-02T10:00:00Z", deckName: "Alpha", slug: "alpha", priceCents: 1000, shareCents: null, refunded: false },
			{ id: "s3", createdAt: "2026-11-30T23:30:00Z", deckName: "Alpha", slug: "alpha", priceCents: 1000, shareCents: 650, refunded: false }
		] });
		const rows = [...view.target.querySelectorAll("tr.sale")].map(row => [...row.children].map(squash));
		expect(rows).toEqual([
			["Nov 3, 2026", "Alpha", "$10.00", "$6.00", "Refunded"],
			["Nov 2, 2026", "Alpha", "$10.00", "being worked out", ""],
			["Nov 30, 2026", "Alpha", "$10.00", "$6.50", ""]
		]);
		expect(squash(view.target.querySelector(".totals"))).toBe("Total sales: 3 (1 refunded) Total earned: $6.50");
		view.close();
	});

	it("the month named between links to the one before and after; none after this month", async () => {
		const view = await mountPage(SalesPage, { sales: [], month: NOVEMBER });
		expect(squash(view.target.querySelector(".month"))).toBe("November 2026");
		expect([...view.target.querySelectorAll(".months a")].map(a => a.getAttribute("href"))).toEqual(["?month=2026-10", "?month=2026-12"]);
		view.close();
		const current = await mountPage(SalesPage, { sales: [], month: { ...NOVEMBER, next: null } });
		expect([...current.target.querySelectorAll(".months a")].map(a => a.getAttribute("aria-label"))).toEqual(["Previous month"]);
		current.close();
	});

	it("loads the asked month's sales in UTC; this month for a missing, bad or future month", async () => {
		vi.useFakeTimers({ now: new Date("2026-12-14T12:00:00Z"), toFake: ["Date"] });
		marketplace.getAuthorSales.mockResolvedValue([]);
		const load = month => salesServer.load({ locals: { userId: "u" }, url: new URL(`http://localhost/author/sales${month ? `?month=${month}` : ""}`) });
		expect((await load("2026-02")).month).toEqual({ name: "February 2026", previous: "2026-01", next: "2026-03" });
		expect(marketplace.getAuthorSales).toHaveBeenLastCalledWith("u", new Date("2026-02-01T00:00:00Z"), new Date("2026-03-01T00:00:00Z"));
		expect((await load("2026-01")).month.previous).toBe("2025-12");
		for (const month of [null, "2026-13", "1999-05", "x", "2027-01", "2026-12"]) {
			expect((await load(month)).month).toEqual({ name: "December 2026", previous: "2026-11", next: null });
		}
		expect(marketplace.getAuthorSales).toHaveBeenLastCalledWith("u", new Date("2026-12-01T00:00:00Z"), new Date("2027-01-01T00:00:00Z"));
		vi.useRealTimers();
	});
});

describe("Author dashboard: Payouts", () => {
	it("no paid deck: nothing to pay out yet", async () => {
		const view = await mountPage(PayoutsPage, { payouts: null });
		expect(view.text()).toContain("Payouts start once you have a paid deck on the marketplace.");
		expect(view.target.querySelector("form")).toBe(null);
		view.close();
	});

	it("a refused payout detail is said once", async () => {
		const view = await mountPage(PayoutsPage, { payouts: payout }, { failed: "payout", errors: ["Choose your bank account's currency"] });
		expect(view.text().split("Choose your bank account's currency").length - 1).toBe(1);
		expect(view.target.querySelector(".payouts form")).toBeTruthy();
		view.close();
	});
});

const post = async (action, fields, locals = { userId: "u" }, params = {}) => {
	const body = new FormData();
	for (const [key, value] of Object.entries(fields)) body.set(key, value);
	try {
		return await action({ request: new Request("http://localhost/author", { method: "POST", body }), locals, params });
	} catch (thrown) {
		return { status: thrown.status, thrown: true };
	}
};

describe("the author page's actions", () => {
	beforeEach(() => {
		marketplace.setOnSale.mockReset();
		marketplace.requestChanges.mockReset();
		marketplace.getListingForDeck.mockReset();
		marketplace.getListingForDeck.mockImplementation(async (userId, deckId) => deckId === OWN ? { id: DECK } : undefined);
	});

	it("on sale: only a deck of the author's own, by a well-formed id", async () => {
		marketplace.setOnSale.mockResolvedValue(true);
		expect(await post(actions.onSale, { deckId: DECK, "on-sale": "false" })).toBe(undefined);
		expect(marketplace.setOnSale).toHaveBeenCalledWith("u", DECK, false);
		expect((await post(actions.onSale, { deckId: "x'; drop", "on-sale": "true" })).status).toBe(404);
		marketplace.setOnSale.mockResolvedValue(false);
		expect((await post(actions.onSale, { deckId: DECK, "on-sale": "true" })).status).toBe(404);
		expect((await post(actions.onSale, { deckId: DECK, "on-sale": "true" }, {})).status).toBe(404);
	});

	it("payout details: only from an author of a paid deck, refusals said back", async () => {
		const locals = { userId: "u", user: { id: "u" } };
		const fields = { "payout-email": "me@example.com", "payout-name": "Me", "payout-currency": "EUR" };
		payouts.sellsDecks.mockResolvedValue(false);
		expect((await post(payoutsServer.actions.payoutDetails, fields, locals)).status).toBe(403);
		expect(payouts.savePayoutDetails).not.toHaveBeenCalled();
		payouts.sellsDecks.mockResolvedValue(true);
		payouts.savePayoutDetails.mockResolvedValue("saved");
		expect(await post(payoutsServer.actions.payoutDetails, fields, locals)).toEqual({ saved: "payout" });
		expect(payouts.savePayoutDetails).toHaveBeenCalledWith(locals.user, { email: "me@example.com", name: "Me", currency: "EUR" });
		payouts.savePayoutDetails.mockResolvedValue("Choose your bank account's currency");
		expect((await post(payoutsServer.actions.payoutDetails, fields, locals)).data.errors).toEqual(["Choose your bank account's currency"]);
	});

	it("the dashboard is only the signed-in user's", async () => {
		await expect(layout.load({ locals: {}, cookies: {} })).rejects.toMatchObject({ status: 404 });
		marketplace.getAuthorDecks.mockResolvedValue({ decks: [], requests: [] });
		expect(await layout.load({ locals: { userId: "u" }, cookies: {} })).toMatchObject({ pageTitle: "Author dashboard", decks: [], requests: [] });
		expect(marketplace.getAuthorDecks).toHaveBeenCalledWith("u");
	});

	const description = JSON.stringify([{ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hi" }] }] } }]);
	const asked = { name: "Alpha Deck", description, previewCardIds: JSON.stringify([DECK]) };
	const OWN = "44444444-4444-4444-8444-444444444444";
	const request = (fields, locals, deckId = OWN) => post(changes.actions.requestChanges, fields, locals, { id: deckId });

	it("request changes: from the author's own deck, what was asked for goes to the request of the deck it is on the marketplace as", async () => {
		marketplace.requestChanges.mockResolvedValue(true);
		expect(await request({ ...asked, keepPendingImage: "true" })).toBe(undefined);
		expect(marketplace.requestChanges).toHaveBeenCalledWith("u", DECK, expect.objectContaining({
			name: "Alpha Deck", previewCardIds: [DECK], image: null, keepPendingImage: true
		}));
	});

	it("request changes refuses a bad name, an empty description, bad card ids and a deck not theirs", async () => {
		expect((await request({ ...asked, name: "abc" })).data.errors).toEqual(["Name must be between 4 and 100 characters"]);
		expect((await request({ ...asked, description: "[]" })).data.errors).toEqual(["A description is required"]);
		expect((await request({ ...asked, previewCardIds: '["x"]' })).data.errors).toEqual(["Invalid sample card selection"]);
		expect(marketplace.requestChanges).not.toHaveBeenCalled();
		marketplace.requestChanges.mockRejectedValue(Object.assign(new Error("Nothing is changed"), { refusal: true }));
		expect((await request(asked)).data.errors).toEqual(["Nothing is changed"]);
		marketplace.requestChanges.mockResolvedValue(false);
		expect((await request(asked)).status).toBe(404);
		marketplace.requestChanges.mockClear();
		expect((await request(asked, undefined, DECK)).status).toBe(404);
		expect(marketplace.requestChanges).not.toHaveBeenCalled();
	});

	it("request changes says nothing of a database failure or a bug", async () => {
		marketplace.requestChanges.mockRejectedValue(Object.assign(new Error('relation "marketplace_change_requests" does not exist'), { code: "42P01" }));
		expect((await request(asked)).data).toBe(undefined);
		marketplace.requestChanges.mockRejectedValue(new TypeError("Cannot read properties of undefined (reading 'previewIds')"));
		expect((await request(asked)).data).toBe(undefined);
	});
});
