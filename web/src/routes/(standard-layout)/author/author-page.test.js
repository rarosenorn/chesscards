import { describe, it, expect, vi, beforeEach } from "vitest"
import { mount, unmount, tick } from "svelte"

vi.mock("$app/forms", () => ({ enhance: () => {} }));
const nav = vi.hoisted(() => ({ goto: null }));
vi.mock("$app/navigation", () => ({ goto: (...args) => nav.goto(...args) }));
const marketplace = vi.hoisted(() => ({
	getAuthorDecks: vi.fn(), getAuthorSales: vi.fn(), rememberSalesRange: vi.fn(), setOnSale: vi.fn(),
	requestChanges: vi.fn(), getDeckForChanges: vi.fn(), getChangeRequest: vi.fn(), getDeckCards: vi.fn(), getListingForDeck: vi.fn()
}));
vi.mock("$lib/server/marketplace.js", () => marketplace);
const payouts = vi.hoisted(() => ({ getPayoutDetails: vi.fn(), getEarnings: vi.fn(), savePayoutDetails: vi.fn(), getPayoutHistory: vi.fn() }));
vi.mock("$lib/server/payouts.js", () => payouts);
vi.mock("$lib/server/decks.js", () => ({ getDeck: vi.fn() }));

const { default: DecksPage } = await import("./+page.svelte");
const { default: SalesPage } = await import("./sales/+page.svelte");
const { default: PayoutsPage } = await import("./payouts/+page.svelte");
const { actions } = await import("./+page.server.js");
const payoutsServer = await import("./payouts/+page.server.js");
const layout = await import("./+layout.server.js");
const salesServer = await import("./sales/+page.server.js");
const salesExport = await import("./sales/export/+server.js");
const payoutsExport = await import("./payouts/export/+server.js");
const changes = await import("../my-flashcards/[id=uuid]/request-changes/+page.server.js");

const DECK = "11111111-1111-4111-8111-111111111111";
const deck = fields => ({
	id: DECK, slug: "alpha", name: "Alpha", price: "10.00", onSale: true, takenDownReason: null, deckId: "own",
	sales: 4, refunds: 1, reviewCount: 2, recommendCount: 1, changes: undefined, ...fields
});
const payout = { email: null, name: null, currency: null, pendingEmail: null, owedCents: 0, owedSalesCents: 0, owedRefundsCents: 0, minimumCents: 1000,
	balanceFrom: "2026-12-01T00:00:00.000Z", balanceTo: "2026-12-31T00:00:00.000Z", payouts: [] };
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
	return {
		...view,
		titles: () => [...view.target.querySelectorAll(".table-title")].map(squash),
		columns: paid => [...section(paid).querySelectorAll("th")].map(squash),
		cells: paid => [...section(paid).querySelectorAll("tr.deck")].map(row => [...row.children].map(squash)),
		buttons: () => [...view.target.querySelectorAll("tr.deck button")].map(button => ({
			text: squash(button),
			onSale: button.form.querySelector("[name=on-sale]").value,
			deckId: button.form.querySelector("[name=deckId]").value
		})),
		notes: () => [...view.target.querySelectorAll("tr.note")].map(squash)
	};
};

const FREE = "22222222-2222-4222-8222-222222222222";
const free = fields => deck({ id: FREE, slug: "beta", name: "Beta", price: "0.00", sales: 6, refunds: 0, reviewCount: 0, recommendCount: 0, ...fields });

describe("Author dashboard: Decks", () => {
	it("nothing on the marketplace: both tables, titled, empty, with no totals", async () => {
		const view = await openDecks();
		expect(view.titles()).toEqual(["Paid decks", "Free decks"]);
		expect(view.columns(true)).toEqual(["Deck", "Price", "Sales", "Refunds", "Reviews", "", ""]);
		expect(view.columns(false)).toEqual(["Deck", "Downloads", "Reviews", "", ""]);
		expect([view.cells(true), view.cells(false)]).toEqual([[], []]);
		expect([...view.target.querySelectorAll("tr.empty")].map(squash)).toEqual(["No paid decks", "No free decks"]);
		expect(view.target.querySelector(".totals")).toBeNull();
		view.close();
	});

	it("a paid deck on sale: a row of its numbers in the paid table, and Unpublish", async () => {
		const view = await openDecks({ decks: [deck()] });
		expect(view.cells(true)).toEqual([["Alpha", "$10.00", "4", "1", "1 (50%)", "Request changes", "Unpublish"]]);
		expect(view.cells(false)).toEqual([]);
		expect(view.target.querySelector("tr.deck a").getAttribute("href")).toBe("/my-flashcards/own/request-changes");
		expect(view.buttons()).toEqual([{ text: "Unpublish", onSale: "false", deckId: DECK }]);
		view.close();
	});

	it("a free deck off sale: in the free table, its downloads, and Publish; no changes to ask for once its own deck is deleted", async () => {
		const view = await openDecks({ decks: [free({ onSale: false, deckId: null })] });
		expect(view.cells(true)).toEqual([]);
		expect(view.cells(false)).toEqual([["Beta", "6", "-", "", "Publish"]]);
		expect(view.buttons()).toEqual([{ text: "Publish", onSale: "true", deckId: FREE }]);
		view.close();
	});

	it("taken down: said in place of the button, and why under the row", async () => {
		const view = await openDecks({ decks: [deck({ takenDownReason: "copied from a book" })] });
		expect(view.cells(true)[0].at(-1)).toBe("Taken down");
		expect(view.buttons()).toEqual([]);
		expect(view.notes()).toEqual(["Taken down by Chesscards: copied from a book"]);
		view.close();
	});

	it("removed for everyone: said so in place of the button, and why under the row", async () => {
		const view = await openDecks({ decks: [deck({ takenDownReason: "copied from a book", removed: true })] });
		expect(view.cells(true)[0].slice(-2)).toEqual(["", "Removed"]);
		expect(view.buttons()).toEqual([]);
		expect(view.notes()).toEqual(["Removed for everyone by Chesscards: copied from a book"]);
		view.close();
	});

	it("changes waiting for review, or rejected with the reason, under the row", async () => {
		const waiting = await openDecks({ decks: [deck({ changes: { status: "pending", parts: ["name", "thumbnail", "sample cards"] } })] });
		expect(waiting.notes()).toEqual(["Changes to the name, thumbnail and sample cards are waiting for review."]);
		waiting.close();
		const rejected = await openDecks({ decks: [free({ changes: { status: "rejected", parts: ["description"], rejectionReason: "too short" } })] });
		expect(rejected.notes()).toEqual(['Changes to the description were rejected: "too short"']);
		expect(rejected.target.querySelector("tr.note td").getAttribute("colspan")).toBe("5");
		rejected.close();
	});

	it("upload requests waiting or rejected, each in its table by price, said in place of the button", async () => {
		const view = await openDecks({ requests: [
			{ id: "r1", deckId: "d1", name: "Waiting", price: "5.00", status: "pending" },
			{ id: "r2", deckId: "d2", name: "Turned down", price: "0.00", status: "rejected", rejectionReason: "empty" }
		] });
		expect(view.cells(true)).toEqual([["Waiting", "$5.00", "-", "-", "-", "", "Upload in review"]]);
		expect(view.cells(false)).toEqual([["Turned down", "-", "-", "", "Upload rejected"]]);
		expect(view.notes()).toEqual(['Rejected: "empty"']);
		expect(view.buttons()).toEqual([]);
		view.close();
	});
});

const NOVEMBER = {
	range: { preset: "previous-month", fromDay: "2026-11-01", toDay: "2026-11-30", today: "2026-12-14", key: "previous-month" },
	since: "2025-03-04",
	deck: null,
	paidDecks: [{ id: DECK, name: "Alpha" }, { id: "33333333-3333-4333-8333-333333333333", name: "Gamma" }]
};

const openSales = async data => {
	const view = await mountPage(SalesPage, { ...NOVEMBER, sales: [], ...data });
	return {
		...view,
		trigger: () => squash(view.target.querySelector(".range-picker .label:not(.unseen)")),
		select: () => view.target.querySelector("select.deck-filter")
	};
};

describe("Author dashboard: Sales", () => {
	beforeEach(() => {
		nav.goto = vi.fn(async () => {});
	});

	it("a money column as wide as its total, measured again once the fonts are in", async () => {
		let fontsIn;
		Object.defineProperty(document, "fonts", { configurable: true, value: { ready: new Promise(resolve => fontsIn = resolve) } });
		const view = await openSales();
		await tick();
		await tick();
		expect(view.target.querySelector(".total-box table").getAttribute("style")).toMatch(/--price: \d{1,2}px/);
		const wide = vi.spyOn(HTMLSpanElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 150 });
		fontsIn();
		await tick();
		await tick();
		const price = () => Number(view.target.querySelector(".total-box table").getAttribute("style").match(/--price: (\d+)px/)[1]);
		expect(price()).toBeGreaterThan(150);
		wide.mockRestore();
		delete document.fonts;
		view.close();
	});

	it("no sales in the month: the table, empty, under totals of nothing", async () => {
		const view = await openSales();
		expect([...view.target.querySelectorAll("th")].map(squash))
			.toEqual(["Date", "Type", "Deck", "Price", "Country", "VAT %", "VAT", "Processing fee", "Chesscards share", "Author share"]);
		expect([...view.target.querySelectorAll("th .explained")].map(label => [squash(label), label.getAttribute("title")])).toEqual([
			["Chesscards share", "25% of (Price - VAT - Processing fee)"], ["Author share", "75% of (Price - VAT - Processing fee)"]
		]);
		expect(view.target.querySelectorAll("tr.sale").length).toBe(0);
		expect(squash(view.target.querySelector("tr.empty"))).toBe("No sales");
		expect(view.target.querySelector(".totals")).toBeNull();
		expect([...view.target.querySelectorAll("tr.total td")].map(squash)).toEqual(["Total", "-", "-", "$0.00", "-", "-", "$0.00", "$0.00", "$0.00", "$0.00"]);
		view.close();
	});

	it("the month's sales and refunds: where to, the price and where it went; a refund takes back all but Stripe's fee", async () => {
		const sale = fields => ({ kind: "sale", deckName: "Alpha", slug: "alpha", refunded: false, ...fields });
		const view = await mountPage(SalesPage, { ...NOVEMBER, sales: [
			sale({ id: "s5", kind: "refund", at: "2026-11-30T23:50:00Z", country: "DE", priceCents: 2000,
				taxCents: 319, taxRate: 19, feeCents: 57, shareCents: 1218, refunded: true }),
			sale({ id: "s3", at: "2026-11-30T23:30:00Z", country: "US", priceCents: 1000, taxCents: 0, taxRate: 0, feeCents: 58, shareCents: 706 }),
			sale({ id: "s4", at: "2026-11-29T09:00:00Z", country: "FR", priceCents: 500, taxCents: 26, taxRate: 5.5, feeCents: 35, shareCents: 329 }),
			sale({ id: "s1", at: "2026-11-03T10:00:00Z", country: "DE", priceCents: 1000, taxCents: 160, taxRate: 19, feeCents: 42, shareCents: 600, refunded: true }),
			sale({ id: "s1", kind: "refund", at: "2026-11-03T12:00:00Z", country: "DE", priceCents: 1000, taxCents: 160, taxRate: 19, feeCents: 42, shareCents: 600, refunded: true }),
			sale({ id: "s2", at: "2026-11-02T10:00:00Z", country: null, priceCents: 1000, taxCents: 0, taxRate: null, feeCents: null, shareCents: null }),
			sale({ id: "s6", at: "2026-11-01T10:00:00Z", country: "DK", priceCents: 1000, taxCents: 200, taxRate: 25, feeCents: null, shareCents: null, refunded: true })
		] });
		const rows = [...view.target.querySelectorAll("tr.sale")].map(row => [...row.children].map(squash));
		expect(rows).toEqual([
			["2026-11-30", "Refund", "Alpha", "-$20.00", "DE", "19%", "-$3.19", "$0.00", "-$4.63", "-$12.18"],
			["2026-11-30", "Sale", "Alpha", "$10.00", "US", "0%", "$0.00", "$0.58", "$2.36", "$7.06"],
			["2026-11-29", "Sale", "Alpha", "$5.00", "FR", "5.5%", "$0.26", "$0.35", "$1.10", "$3.29"],
			["2026-11-03", "Refund", "Alpha", "-$10.00", "DE", "19%", "-$1.60", "$0.00", "-$2.40", "-$6.00"],
			["2026-11-03", "Sale", "Alpha", "$10.00", "DE", "19%", "$1.60", "$0.42", "$1.98", "$6.00"],
			["2026-11-02", "Sale", "Alpha", "$10.00", "-", "-", "$0.00", "-", "-", "-"],
			["2026-11-01", "Sale", "Alpha", "$10.00", "DK", "25%", "$2.00", "-", "-", "-"]
		]);
		expect(view.target.querySelectorAll("tr.sale.refund").length).toBe(2);
		// money going back in red, its minus kept
		expect([...view.target.querySelectorAll("tr.sale.refund")[0].querySelectorAll("td.negative")].map(squash))
			.toEqual(["-$20.00", "-$3.19", "-$4.63", "-$12.18"]);
		expect([...view.target.querySelectorAll("tr.total td.negative")].map(squash)).toEqual(["-$0.93", "-$1.59", "-$1.83"]);
		// the amounts added up; the sales still without a fee only in Price and VAT
		expect([...view.target.querySelectorAll("tr.total td")].map(squash)).toEqual(["Total", "-", "-", "$15.00", "-", "-", "-$0.93", "$1.35", "-$1.59", "-$1.83"]);
		view.close();
	});

	it("sorts by date, latest first, by type, refunds first, or by deck name; pressing again turns it round", async () => {
		const sale = (id, deckName, at, kind = "sale") => ({ kind, id, deckName, slug: "x", refunded: kind === "refund", at, country: "US",
			priceCents: 1000, taxCents: 0, taxRate: 0, feeCents: 50, shareCents: 712 });
		const view = await openSales({ sales: [
			sale("s3", "Beta", "2026-11-20T10:00:00Z"), sale("s2", "Alpha", "2026-11-10T10:00:00Z"), sale("s1", "Beta", "2026-11-01T10:00:00Z")
		] });
		const order = () => [...view.target.querySelectorAll("tr.sale")].map(row => squash(row.children[0]) + " " + squash(row.children[2]));
		const press = async label => {
			[...view.target.querySelectorAll(".sort-btn")].find(button => squash(button) === label).click();
			await tick();
		};
		const sorted = () => [...view.target.querySelectorAll("th[aria-sort]")].map(th => th.getAttribute("aria-sort"));
		expect([order(), sorted()]).toEqual([["2026-11-20 Beta", "2026-11-10 Alpha", "2026-11-01 Beta"], ["descending", "none", "none"]]);
		await press("Deck");
		expect([order(), sorted()]).toEqual([["2026-11-10 Alpha", "2026-11-20 Beta", "2026-11-01 Beta"], ["none", "none", "ascending"]]);
		await press("Deck");
		expect(order()).toEqual(["2026-11-20 Beta", "2026-11-01 Beta", "2026-11-10 Alpha"]);
		await press("Date");
		expect(order()).toEqual(["2026-11-20 Beta", "2026-11-10 Alpha", "2026-11-01 Beta"]);
		await press("Date");
		expect([order(), sorted()]).toEqual([["2026-11-01 Beta", "2026-11-10 Alpha", "2026-11-20 Beta"], ["ascending", "none", "none"]]);
		view.close();

		const mixed = await openSales({ sales: [
			sale("s3", "Beta", "2026-11-20T10:00:00Z"), sale("s2", "Alpha", "2026-11-12T10:00:00Z", "refund"), sale("s2", "Alpha", "2026-11-10T10:00:00Z"),
			sale("s1", "Beta", "2026-11-05T10:00:00Z", "refund"), sale("s1", "Beta", "2026-11-01T10:00:00Z")
		] });
		const types = () => [...mixed.target.querySelectorAll("tr.sale")].map(row => squash(row.children[0]) + " " + squash(row.children[1]));
		[...mixed.target.querySelectorAll(".sort-btn")].find(button => squash(button) === "Type").click();
		await tick();
		expect(types()).toEqual(["2026-11-12 Refund", "2026-11-05 Refund", "2026-11-20 Sale", "2026-11-10 Sale", "2026-11-01 Sale"]);
		[...mixed.target.querySelectorAll(".sort-btn")].find(button => squash(button) === "Type").click();
		await tick();
		expect(types()).toEqual(["2026-11-20 Sale", "2026-11-10 Sale", "2026-11-01 Sale", "2026-11-12 Refund", "2026-11-05 Refund"]);
		mixed.close();
	});

	it("no paid deck on the marketplace: the empty table under the dates, deck and Download CSV greyed; nothing asked of the database", async () => {
		const view = await openSales({ paidDecks: [] });
		expect([view.target.querySelector(".range-picker .trigger").disabled, view.select().disabled]).toEqual([true, true]);
		expect([view.target.querySelector("a.export"), view.target.querySelector(".export").getAttribute("aria-disabled")]).toEqual([null, "true"]);
		expect(squash(view.target.querySelector("tr.empty"))).toBe("No sales");
		view.close();
		marketplace.getAuthorSales.mockClear();
		const loaded = await salesServer.load({ locals: { userId: "u" }, parent: async () => ({ decks: [free()] }), url: new URL("http://localhost/author/sales") });
		expect([loaded.sales, loaded.paidDecks, loaded.since]).toEqual([[], [], null]);
		expect(marketplace.getAuthorSales).not.toHaveBeenCalled();
	});

	it("the range's days on its button; each sale dated YYYY-MM-DD", async () => {
		const view = await openSales({ sales: [{ kind: "sale", id: "s1", deckName: "Alpha", slug: "alpha", refunded: false, at: "2025-03-04T10:00:00Z",
			country: "US", priceCents: 1000, taxCents: 0, taxRate: 0, feeCents: 58, shareCents: 706 }] });
		expect([view.trigger(), squash(view.target.querySelector("tr.sale td"))]).toEqual(["2026-11-01 - 2026-11-30", "2025-03-04"]);
		view.close();
		const own = await openSales({ range: { preset: null, fromDay: "2025-12-20", toDay: "2026-01-05", today: "2026-12-14", key: "2025-12-20_2026-01-05" },
			sales: [{ kind: "sale", id: "s1", deckName: "Alpha", slug: "alpha", refunded: false, at: "2025-12-24T10:00:00Z",
				country: "US", priceCents: 1000, taxCents: 0, taxRate: 0, feeCents: 58, shareCents: 706 }] });
		expect([own.trigger(), squash(own.target.querySelector("tr.sale td"))]).toEqual(["2025-12-20 - 2026-01-05", "2025-12-24"]);
		own.close();
		const all = await openSales({ range: { preset: "all-time", fromDay: "2025-03-01", toDay: "2026-12-14", today: "2026-12-14", key: "all-time" },
			sales: [{ kind: "sale", id: "s1", deckName: "Alpha", slug: "alpha", refunded: false, at: "2025-03-04T10:00:00Z",
				country: "US", priceCents: 1000, taxCents: 0, taxRate: 0, feeCents: 58, shareCents: 706 }] });
		expect([all.trigger(), squash(all.target.querySelector("tr.sale td"))]).toEqual(["2025-03-01 - 2026-12-14", "2025-03-04"]);
		all.close();
		const none = await openSales({ range: { preset: "all-time", fromDay: null, toDay: null, today: "2026-12-14", key: "all-time" }, since: null });
		expect(none.trigger()).toBe("All time");
		none.close();
		all.close();
	});

	it("a deck chosen: kept by every link; choosing another, or All decks, goes there in the same period", async () => {
		const view = await openSales({ deck: DECK });
		expect(view.select().value).toBe(DECK);
		expect([...view.select().options].map(option => option.textContent)).toEqual(["All decks", "Alpha", "Gamma"]);
		expect(view.target.querySelector("a.export").getAttribute("href")).toBe(`/author/sales/export?range=previous-month&deck=${DECK}`);
		view.select().value = "33333333-3333-4333-8333-333333333333";
		view.select().dispatchEvent(new Event("change", { bubbles: true }));
		expect(nav.goto).toHaveBeenLastCalledWith("?range=previous-month&deck=33333333-3333-4333-8333-333333333333", { noScroll: true, keepFocus: true });
		view.select().value = "";
		view.select().dispatchEvent(new Event("change", { bubbles: true }));
		expect(nav.goto).toHaveBeenLastCalledWith("?range=previous-month", { noScroll: true, keepFocus: true });
		view.close();
	});

	it("loads a preset or days of one's own, in UTC days; Month to date for anything else; days to come stop at today; All time from the first paid deck's listing", async () => {
		vi.useFakeTimers({ now: new Date("2026-12-14T12:00:00Z"), toFake: ["Date"] });
		marketplace.getAuthorSales.mockResolvedValue([]);
		let decks = [deck({ listedDay: "2025-06-10" }), deck({ id: "33333333-3333-4333-8333-333333333333", name: "Gamma", listedDay: "2025-02-01" }), free({ listedDay: "2024-01-01" })];
		const load = query => salesServer.load({ locals: { userId: "u" }, parent: async () => ({ decks }), url: new URL(`http://localhost/author/sales${query}`) });
		const utc = text => new Date(`${text}T00:00:00Z`);
		const loaded = async (query, from, to) => {
			const { range } = await load(query);
			expect(marketplace.getAuthorSales).toHaveBeenLastCalledWith("u", from && utc(from), to && utc(to), null);
			return range;
		};

		const monthToDate = { preset: "month-to-date", fromDay: "2026-12-01", toDay: "2026-12-14", today: "2026-12-14", key: "month-to-date" };
		for (const query of ["", "?range=month-to-date", "?range=junk", "?period=2026-11", "?from=2026-11-01", "?from=2026-11-31&to=2026-12-02",
			"?from=2027-01-01&to=2027-01-05", "?from=x&to=2026-12-01", "?range=junk&from=2026-11-01&to=2026-11-02"]) {
			expect(await loaded(query, "2026-12-01", "2026-12-15")).toEqual(monthToDate);
		}
		expect(await loaded("?range=previous-month", "2026-11-01", "2026-12-01")).toEqual({ preset: "previous-month", fromDay: "2026-11-01", toDay: "2026-11-30", today: "2026-12-14", key: "previous-month" });
		expect(await loaded("?range=year-to-date", "2026-01-01", "2026-12-15")).toEqual({ preset: "year-to-date", fromDay: "2026-01-01", toDay: "2026-12-14", today: "2026-12-14", key: "year-to-date" });
		expect(await loaded("?range=previous-year", "2025-01-01", "2026-01-01")).toEqual({ preset: "previous-year", fromDay: "2025-01-01", toDay: "2025-12-31", today: "2026-12-14", key: "previous-year" });
		expect(await loaded("?range=all-time", null, null)).toEqual({ preset: "all-time", fromDay: "2025-02-01", toDay: "2026-12-14", today: "2026-12-14", key: "all-time" });
		expect(await loaded("?from=2026-03-05&to=2026-04-06", "2026-03-05", "2026-04-07")).toEqual({ preset: null, fromDay: "2026-03-05", toDay: "2026-04-06", today: "2026-12-14", key: "2026-03-05_2026-04-06" });
		expect((await loaded("?from=2026-04-06&to=2026-03-05", "2026-03-05", "2026-04-07")).key).toBe("2026-03-05_2026-04-06");
		expect((await loaded("?from=2026-12-10&to=2027-02-01", "2026-12-10", "2026-12-15")).key).toBe("2026-12-10_2026-12-14");
		expect((await loaded("?from=2026-12-14&to=2026-12-14", "2026-12-14", "2026-12-15")).key).toBe("2026-12-14_2026-12-14");

		expect((await load("")).since).toBe("2025-02-01");
		const alpha = await load(`?range=all-time&deck=${DECK}`);
		expect([alpha.since, alpha.range.fromDay]).toEqual(["2025-06-10", "2025-06-10"]);
		expect(marketplace.getAuthorSales).toHaveBeenLastCalledWith("u", null, null, DECK);
		decks = [free({ listedDay: "2024-01-01" })];
		const none = await load("?range=all-time");
		expect([none.since, none.range.fromDay, none.range.toDay]).toEqual([null, null, null]);
		vi.useRealTimers();
	});

	it("the last preset picked opens the tab next time, for anything that isn't a range; days of one's own and a deck aren't kept", async () => {
		vi.useFakeTimers({ now: new Date("2026-12-14T12:00:00Z"), toFake: ["Date"] });
		marketplace.getAuthorSales.mockResolvedValue([]);
		marketplace.rememberSalesRange.mockReset();
		const decks = [deck({ listedDay: "2025-06-10" })];
		// the user row, as each request's session reads it
		const user = { salesRange: "month-to-date" };
		marketplace.rememberSalesRange.mockImplementation(async (userId, preset) => { user.salesRange = preset });
		const load = query => salesServer.load({ locals: { userId: "u", user: { ...user } }, parent: async () => ({ decks }), url: new URL(`http://localhost/author/sales${query}`) });

		expect((await load("")).range.preset).toBe("month-to-date");
		await load("?range=month-to-date");
		expect(marketplace.rememberSalesRange).not.toHaveBeenCalled();
		await load(`?range=year-to-date&deck=${DECK}`);
		expect(marketplace.rememberSalesRange).toHaveBeenLastCalledWith("u", "year-to-date");
		const next = await load("");
		expect([next.range.preset, next.deck]).toEqual(["year-to-date", null]);
		expect((await load("?range=junk")).range.preset).toBe("year-to-date");
		expect((await load("?from=x&to=2026-12-01")).range.preset).toBe("year-to-date");

		expect((await load("?from=2026-03-05&to=2026-04-06")).range.key).toBe("2026-03-05_2026-04-06");
		expect((await load("")).range.preset).toBe("year-to-date");
		await load("?range=year-to-date");
		expect(marketplace.rememberSalesRange).toHaveBeenCalledTimes(1);
		await load("?range=previous-month");
		expect((await load("")).range.preset).toBe("previous-month");
		expect(marketplace.rememberSalesRange).toHaveBeenCalledTimes(2);

		user.salesRange = "junk";
		expect((await load("")).range.preset).toBe("month-to-date");
		vi.useRealTimers();
	});

	it("a deck asked for: only one of the author's paid decks; the deck list is those", async () => {
		marketplace.getAuthorSales.mockResolvedValue([]);
		const decks = [deck(), free()];
		const load = query => salesServer.load({ locals: { userId: "u" }, parent: async () => ({ decks }), url: new URL(`http://localhost/author/sales?range=all-time${query}`) });
		const mine = await load(`&deck=${DECK}`);
		expect([mine.deck, mine.paidDecks]).toEqual([DECK, [{ id: DECK, name: "Alpha" }]]);
		expect(marketplace.getAuthorSales).toHaveBeenLastCalledWith("u", null, null, DECK);
		for (const other of [`&deck=${FREE}`, "&deck=44444444-4444-4444-8444-444444444444", "&deck=junk", "&deck="]) {
			expect((await load(other)).deck).toBe(null);
			expect(marketplace.getAuthorSales).toHaveBeenLastCalledWith("u", null, null, null);
		}
	});
});

describe("Author dashboard: Sales as CSV", () => {
	const get = async (query, locals = { userId: "u" }) => {
		try {
			return await salesExport.GET({ locals, url: new URL(`http://localhost/author/sales/export${query}`) });
		} catch (thrown) {
			return { status: thrown.status };
		}
	};

	beforeEach(() => {
		marketplace.getAuthorDecks.mockResolvedValue({ decks: [deck(), free()], requests: [] });
	});

	it("the rows the tab shows, in dollars, a refund negative, the share blank until Stripe gives the fee; named for the period and deck", async () => {
		vi.useFakeTimers({ now: new Date("2026-12-14T12:00:00Z"), toFake: ["Date"] });
		const sale = fields => ({ kind: "sale", deckName: "Alpha", slug: "alpha", refunded: false, ...fields });
		marketplace.getAuthorSales.mockResolvedValue([
			sale({ id: "s5", kind: "refund", at: "2026-11-30T23:50:00Z", country: "DE", priceCents: 2000, taxCents: 319, taxRate: 19, feeCents: 57, shareCents: 1218, refunded: true }),
			sale({ id: "s4", at: "2026-11-29T09:00:00Z", country: "FR", priceCents: 500, taxCents: 26, taxRate: 5.5, feeCents: 35, shareCents: 329 }),
			sale({ id: "s2", at: "2026-11-02T10:00:00Z", deckName: '=HYPERLINK("x"), "quoted"', country: null, priceCents: 1000, taxCents: 0, taxRate: null, feeCents: null, shareCents: null })
		]);
		const response = await get(`?range=previous-month&deck=${DECK}`);
		expect(marketplace.getAuthorSales).toHaveBeenLastCalledWith("u", new Date("2026-11-01T00:00:00Z"), new Date("2026-12-01T00:00:00Z"), DECK);
		expect(response.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
		expect(response.headers.get("Content-Disposition")).toBe('attachment; filename="chesscards-sales-2026-11-01-to-2026-11-30-alpha.csv"');
		const bytes = new Uint8Array(await response.arrayBuffer());
		expect([...bytes.slice(0, 3)]).toEqual([0xEF, 0xBB, 0xBF]);
		expect(new TextDecoder().decode(bytes).split("\r\n")).toEqual([
			"Date,Type,Deck,Price (USD),Country,VAT %,VAT (USD),Processing fee (USD),Chesscards share (USD),Author share (USD)",
			"2026-11-30,Refund,Alpha,-20.00,DE,19,-3.19,0.00,-4.63,-12.18",
			"2026-11-29,Sale,Alpha,5.00,FR,5.5,0.26,0.35,1.10,3.29",
			`2026-11-02,Sale,"'=HYPERLINK(""x""), ""quoted""",10.00,,,0.00,,,`,
			""
		]);
		expect((await get("?range=all-time")).headers.get("Content-Disposition")).toBe('attachment; filename="chesscards-sales-all-time.csv"');
		expect(marketplace.getAuthorSales).toHaveBeenLastCalledWith("u", null, null, null);
		expect((await get("?from=2026-03-05&to=2026-04-06")).headers.get("Content-Disposition")).toBe('attachment; filename="chesscards-sales-2026-03-05-to-2026-04-06.csv"');
		expect(marketplace.getAuthorSales).toHaveBeenLastCalledWith("u", new Date("2026-03-05T00:00:00Z"), new Date("2026-04-07T00:00:00Z"), null);
		vi.useRealTimers();
	});

	it("only the author's own paid deck narrows it; logged out, nothing", async () => {
		marketplace.getAuthorSales.mockResolvedValue([]);
		for (const other of [`&deck=${FREE}`, "&deck=44444444-4444-4444-8444-444444444444", "&deck=junk"]) {
			await get(`?range=year-to-date${other}`);
			expect(marketplace.getAuthorSales.mock.lastCall[3]).toBe(null);
		}
		marketplace.getAuthorSales.mockClear();
		expect((await get("?range=all-time", {})).status).toBe(404);
		expect(marketplace.getAuthorSales).not.toHaveBeenCalled();
	});
});

describe("Author dashboard: Payouts", () => {
	it("no paid deck: the usual page, empty, the details ready to be filled in", async () => {
		payouts.getPayoutDetails.mockResolvedValue({ email: null, name: null, currency: null, pendingEmail: null });
		const { email, name, currency, pendingEmail, ...earnings } = payout;
		payouts.getEarnings.mockResolvedValue(earnings);
		const view = await mountPage(PayoutsPage, await payoutsServer.load({ locals: { userId: "u" } }));
		expect(squash(view.target.querySelector("tr.summary"))).toContain("$0.00");
		expect(squash(view.target.querySelector("tr.empty"))).toBe("No payouts");
		expect(view.text()).toContain("How payouts work");
		[...view.target.querySelectorAll("button")].find(button => squash(button) === "Add payout email").click();
		await tick();
		expect(view.target.querySelector(".payouts form")).toBeTruthy();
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

	it("payout details: only from someone signed in, refusals said back", async () => {
		const locals = { userId: "u", user: { id: "u" } };
		const fields = { "payout-email": "me@example.com", "payout-name": "Me", "payout-currency": "EUR" };
		expect((await post(payoutsServer.actions.payoutDetails, fields, {})).status).toBe(403);
		expect(payouts.savePayoutDetails).not.toHaveBeenCalled();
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

describe("Author dashboard: Payout history as CSV", () => {
	it("every payout, in dollars, refunds negative, one still processing; with the link only when there are payouts; logged out, nothing", async () => {
		payouts.getPayoutHistory.mockResolvedValue([
			{ id: "p2", paidAt: null, periodFrom: "2026-11-01", periodTo: "2026-11-30", salesCents: 5078, refundsCents: 1157, amountCents: 3921, monthKey: "2026-11" },
			{ id: "p1", paidAt: "2026-11-02T10:20:00Z", periodFrom: "2026-08-01", periodTo: "2026-10-31", salesCents: 4384, refundsCents: 0, amountCents: 4384, monthKey: "2026-10" }
		]);
		const response = await payoutsExport.GET({ locals: { userId: "u" } });
		expect(payouts.getPayoutHistory).toHaveBeenLastCalledWith("u");
		expect(response.headers.get("Content-Disposition")).toBe('attachment; filename="chesscards-payouts.csv"');
		expect((await response.text()).replace(/^\uFEFF/, "").split("\r\n")).toEqual([
			"Paid,Period from,Period to,Author share (USD),Refunds (USD),Net (USD)",
			"Processing,2026-11-01,2026-11-30,50.78,-11.57,39.21",
			"2026-11-02,2026-08-01,2026-10-31,43.84,0.00,43.84",
			""
		]);
		const status = await payoutsExport.GET({ locals: {} }).then(() => 200, thrown => thrown.status);
		expect(status).toBe(404);

		const withPayouts = await mountPage(PayoutsPage, { payouts: { ...payout, payouts: await payouts.getPayoutHistory("u") } });
		expect(withPayouts.target.querySelector("a.export").getAttribute("href")).toBe("/author/payouts/export");
		withPayouts.close();
		const none = await mountPage(PayoutsPage, { payouts: payout });
		expect(none.target.querySelector("a.export")).toBe(null);
		none.close();
	});
});
