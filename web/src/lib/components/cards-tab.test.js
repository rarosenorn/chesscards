import { describe, it, expect, beforeEach, vi } from "vitest"
import { mount, unmount, tick } from "svelte"
import { createEmptyCard } from "ts-fsrs"
import { reactiveProps } from "./move-ref-click.svelte.js"

// The Browse tab mounted outside the app: the server it moves cards with is a
// stand-in that records what it was asked and answers with the deck as given.
const remote = vi.hoisted(() => ({
	moveCards: vi.fn(),
	listDecks: vi.fn(async () => [
		{ id: "other", name: "Other", level: 0 }, { id: "o1", name: "Other inside", level: 1 },
		{ id: "deck", name: "The deck", level: 0 }, { id: "a", name: "First", level: 1 }, { id: "a1", name: "Inner", level: 2 }
	]),
	copyCards: vi.fn(),
	rememberBrowseTableWidth: vi.fn(async () => {})
}));
vi.mock("$lib/deck.remote.js", () => remote);
vi.mock("$app/state", () => ({ page: { url: new URL("http://localhost/my-flashcards/deck/browse"), params: { id: "deck" } } }));
vi.mock("$lib/cards.remote.js", () => ({
	updateCardContent: vi.fn(async () => {}),
	updateCardType: vi.fn(async () => {}),
	deleteCards: vi.fn(async () => {})
}));

const { default: Cards } = await import("./Cards.svelte");
const { default: ModalHost } = await import("./ModalHost.svelte");
const { settleModal, modalState } = await import("$lib/modals.svelte.js");

const text = words => [{ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] } }];
const card = (id, deck_id, position, extra = {}) => ({
	...createEmptyCard(new Date(Date.now() - 1000)),
	id, deck_id, position, card_type: "basic", finished_at: null, front: text(`Front ${id}`), back: text(`Back ${id}`), ...extra
});
// The deck: two cards of its own, First (one card) holding Inner (one), and a
// marketplace deck taken (one card, read only).
const deckOf = () => ({
	id: "deck", name: "The deck", isMarketplace: false, ancestors: [],
	decks: [
		{ id: "deck", name: "The deck", position: 1, parent_id: null, in_order: false },
		{ id: "a", name: "First", position: 1, parent_id: "deck", in_order: true },
		{ id: "a1", name: "Inner", position: 1, parent_id: "a", in_order: true },
		{ id: "t", name: "Taken", position: 2, parent_id: "deck", in_order: true, bought: true, instance_id: "t" }
	],
	cards: [
		card("x1", "deck", 1), card("x2", "deck", 2), card("y1", "a", 1), card("z1", "a1", 1),
		card("m1", "t", 1, { marketplace_deck_instance_id: "t" })
	]
});

describe("the Browse tab", () => {
	beforeEach(() => {
		globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
		globalThis.AudioContext = class { constructor() { this.state = "running" } createBufferSource() { return { connect() {}, start() {} } } };
		remote.moveCards.mockReset();
		remote.copyCards.mockReset();
		HTMLDialogElement.prototype.showModal ??= function () { this.open = true };
		HTMLDialogElement.prototype.close ??= function () { this.open = false; this.dispatchEvent(new Event("close")) };
	});

	const open = async deck => {
		const target = document.createElement("div");
		document.body.append(target);
		const shared = reactiveProps(deck);
		remote.moveCards.mockImplementation(async () => JSON.parse(JSON.stringify(shared)));
		const app = mount(Cards, { target, context: new Map([["deck", shared], ["cardDrafts", reactiveProps({})]]) });
		await tick();
		return {
			target, deck: shared,
			// each row as [order, front], a header as its name
			rows: () => [...target.querySelectorAll("tbody tr")].map(tr =>
				tr.classList.contains("subdeck-row")
					? `# ${tr.textContent.trim()}`
					: tr.dataset.cardRow ? `${tr.querySelector(".col-order").textContent.trim()} ${tr.children[1].textContent.trim()}` : tr.textContent.trim()),
			row: id => target.querySelector(`tr[data-card-row="${id}"]`),
			close: () => { unmount(app); target.remove(); }
		};
	}

	it("has a divider that sizes the list, by drag, arrow key and double click, and saves where it is left", async () => {
		const save = remote.rememberBrowseTableWidth;
		save.mockClear();
		const view = await open(deckOf());
		const box = view.target.querySelector(".browse-container");
		const divider = view.target.querySelector(".divider");
		const width = () => parseInt(box.style.getPropertyValue("--table-width"));
		Object.defineProperty(box, "clientWidth", { value: 1600, configurable: true });
		Object.defineProperty(view.target.querySelector(".left-pane"), "offsetWidth", { get: width, configurable: true });
		const point = async (type, clientX) => { divider.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX })); await tick(); };
		expect(width()).toBe(680);

		await point("pointerdown", 680);
		await point("pointermove", 780);
		await point("pointermove", 800);
		expect(width()).toBe(800);
		expect(save).not.toHaveBeenCalled();
		await point("pointerup", 800);
		expect(save.mock.calls).toEqual([[800]]);
		await point("pointermove", 900);
		expect(width()).toBe(800);

		// neither pane is squeezed away
		await point("pointerdown", 800);
		await point("pointermove", 10);
		expect(width()).toBe(480);
		await point("pointermove", 1590);
		expect(width()).toBe(1180);
		await point("pointerup", 1590);

		// a plain click saves nothing
		save.mockClear();
		await point("pointerdown", 1180);
		await point("pointerup", 1180);
		expect(save).not.toHaveBeenCalled();

		// a held key is saved once, as it is let go
		const press = async (type, key) => { divider.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, cancelable: true })); await tick(); };
		await press("keydown", "ArrowLeft");
		await press("keydown", "ArrowLeft");
		expect(width()).toBe(1140);
		expect(save).not.toHaveBeenCalled();
		await press("keyup", "ArrowLeft");
		await press("keyup", "Tab");
		expect(save.mock.calls).toEqual([[1140]]);
		await point("dblclick", 1140);
		expect(width()).toBe(680);
		expect(save.mock.calls).toEqual([[1140], [680]]);

		// put back in a window with no room for it, the default is what is kept
		Object.defineProperty(box, "clientWidth", { value: 1000, configurable: true });
		await point("dblclick", 580);
		expect(save.mock.calls.at(-1)).toEqual([680]);

		// nor does pushing it on against the end of that window's room
		Object.defineProperty(view.target.querySelector(".left-pane"), "offsetWidth", { get: () => Math.min(width(), 580) });
		await press("keydown", "ArrowRight");
		await press("keyup", "ArrowRight");
		expect(width()).toBe(680);
		await press("keydown", "ArrowLeft");
		expect(width()).toBe(560);
		view.close();
	})

	it("lists the deck's own cards first, then each deck inside under its header, numbered by its place", async () => {
		const view = await open(deckOf());
		expect(view.rows()).toEqual([
			"1 Front x1", "2 Front x2",
			"# First", "1.1 Front y1",
			"# Inner", "1.1.1 Front z1",
			"# Taken", "2.1 Front m1"
		]);
		view.close();
	})

	it("moves a card to the place typed, in whichever deck that names", async () => {
		const view = await open(deckOf());
		const order = view.row("x2").querySelector(".col-order");
		order.dispatchEvent(new MouseEvent("mousedown", { button: 0, bubbles: true }));
		window.dispatchEvent(new MouseEvent("mouseup", {}));
		await tick();
		const input = view.row("x2").querySelector(".order-input");
		expect(input.value).toBe("2");
		input.value = "1.1.1";
		input.dispatchEvent(new Event("input", { bubbles: true }));
		input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
		await tick();
		expect(remote.moveCards).toHaveBeenCalledWith({ deckId: "deck", cardIds: ["x2"], targetDeckId: "a1", index: 0 });
		view.close();
	})

	it("refuses a typed place in a marketplace deck, or in no deck at all", async () => {
		const view = await open(deckOf());
		for (const typed of ["2.1", "9.1", "1.x"]) {
			const order = view.row("x1").querySelector(".col-order");
			order.dispatchEvent(new MouseEvent("mousedown", { button: 0, bubbles: true }));
			window.dispatchEvent(new MouseEvent("mouseup", {}));
			await tick();
			const input = view.row("x1").querySelector(".order-input");
			input.value = typed;
			input.dispatchEvent(new Event("input", { bubbles: true }));
			input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
			await tick();
		}
		expect(remote.moveCards).not.toHaveBeenCalled();
		view.close();
	})

	it("keeps a marketplace deck's cards as they are: no handle, no menu, no type to change", async () => {
		const view = await open(deckOf());
		const taken = view.row("m1");
		expect(taken.querySelector(".grip")).toBeFalsy();
		expect(taken.querySelector("select")).toBeFalsy();
		taken.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
		await tick();
		expect(view.target.querySelector(".context-menu")).toBeFalsy();
		// a card of the user's own has all three
		expect(view.row("x1").querySelector(".grip")).toBeTruthy();
		expect(view.row("x1").querySelector("select")).toBeTruthy();
		view.row("x1").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
		await tick();
		expect(view.target.querySelector(".context-menu")).toBeTruthy();
		view.close();
	})

	// the deck picked in a popup, as My flashcards' Move to picks one: the
	// tree closed but for the way down to the card's own deck
	const pickFromMenu = async (view, label) => {
		const host = mount(ModalHost, { target: view.target });
		const settle = async () => { for (let i = 0; i < 5; i++) { await tick(); await new Promise(resolve => setTimeout(resolve)); } };
		view.row("y1").dispatchEvent(new MouseEvent("mousedown", { button: 0, bubbles: true }));
		window.dispatchEvent(new MouseEvent("mouseup", {}));
		view.row("y1").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
		await settle();
		const menu = view.target.querySelector(".context-menu");
		expect([...menu.querySelectorAll("button")].map(el => el.textContent.trim())).toEqual(["Edit card", "Move to", "Copy to", "Delete card"]);
		[...menu.querySelectorAll("button")].find(el => el.textContent.trim() === label).click();
		await settle();
		const dialog = view.target.querySelector("dialog");
		const rows = () => [...dialog.querySelectorAll(".destination")].map(el => el.textContent.trim());
		return { host, dialog, rows, settle };
	};

	it("moves cards to the end of a deck picked in a popup, the tree open down to the card's deck", async () => {
		const view = await open(deckOf());
		const { host, dialog, rows, settle } = await pickFromMenu(view, "Move to");
		expect(view.target.querySelector(".context-menu")).toBeFalsy();
		expect(dialog.querySelector("h2").textContent).toBe("Move card");
		expect(rows()).toEqual(["Other", "The deck", "First"]);
		const confirm = [...dialog.querySelectorAll(".actions button")].find(el => el.textContent.trim() === "Move");
		confirm.click();
		await settle();
		expect(remote.moveCards).not.toHaveBeenCalled();
		const again = await pickFromMenu(view, "Move to");
		[...again.dialog.querySelectorAll("[role=radio]")].find(el => el.textContent.trim() === "Other").click();
		await tick();
		[...again.dialog.querySelectorAll(".actions button")].find(el => el.textContent.trim() === "Move").click();
		await again.settle();
		expect(remote.moveCards).toHaveBeenCalledWith({ deckId: "deck", cardIds: ["y1"], targetDeckId: "other", index: null });
		unmount(host);
		unmount(again.host);
		view.close();
	})

	it("copies cards to a deck picked the same way, Cancel copying nothing", async () => {
		const view = await open(deckOf());
		remote.copyCards.mockImplementation(async () => JSON.parse(JSON.stringify(view.deck)));
		const first = await pickFromMenu(view, "Copy to");
		expect(first.dialog.querySelector("h2").textContent).toBe("Copy card");
		[...first.dialog.querySelectorAll("[role=radio]")].find(el => el.textContent.trim() === "First").click();
		[...first.dialog.querySelectorAll(".actions button")].find(el => el.textContent.trim() === "Cancel").click();
		await first.settle();
		expect(remote.copyCards).not.toHaveBeenCalled();
		const second = await pickFromMenu(view, "Copy to");
		second.dialog.querySelector(".destination .expander:not(.empty)").click();
		await tick();
		expect(second.rows()).toEqual(["Other", "Other inside", "The deck", "First"]);
		[...second.dialog.querySelectorAll("[role=radio]")].find(el => el.textContent.trim() === "Other inside").click();
		[...second.dialog.querySelectorAll(".actions button")].find(el => el.textContent.trim() === "Copy").click();
		await second.settle();
		expect(remote.copyCards).toHaveBeenCalledWith({ deckId: "deck", cardIds: ["y1"], targetDeckId: "o1" });
		unmount(first.host);
		unmount(second.host);
		view.close();
	})

	it("runs backwards with Order descending, the deck's own cards last", async () => {
		const view = await open(deckOf());
		[...view.target.querySelectorAll("thead button")].find(el => el.textContent.trim().startsWith("Order")).click();
		await tick();
		expect(view.rows()).toEqual([
			"# Taken", "2.1 Front m1",
			"# First", "1.1 Front y1",
			"# Inner", "1.1.1 Front z1",
			"2 Front x2", "1 Front x1"
		]);
		view.close();
	})

	it("is a plain list for a deck with nothing inside it", async () => {
		const view = await open({
			...deckOf(),
			decks: [{ id: "deck", name: "The deck", position: 1, parent_id: null, in_order: true }],
			cards: [card("x1", "deck", 1), card("x2", "deck", 2)]
		});
		expect(view.rows()).toEqual(["1 Front x1", "2 Front x2"]);
		view.close();
	})

	it("gives a puzzle seen before the day it was due, and new only to one never seen", async () => {
		const due = new Date(Date.now() - 3 * 864e5), last_review = new Date(Date.now() - 10 * 864e5);
		const view = await open({
			...deckOf(),
			decks: [{ id: "deck", name: "The deck", position: 1, parent_id: null, in_order: true }],
			cards: [card("p1", "deck", 1, { card_type: "puzzle", due, last_review, reps: 1 }), card("p2", "deck", 2, { card_type: "puzzle" })]
		});
		expect(view.row("p1").children[3].textContent.trim()).toMatch(/\d/);
		expect(view.row("p2").children[3].textContent.trim()).toBe("new");
		view.close();
	})

	describe("with the selected card in a collapsed deck", () => {
		const errors = [];
		const noted = event => { errors.push(event.message); event.preventDefault(); };
		const settle = async () => { for (let i = 0; i < 5; i++) { await tick(); await new Promise(resolve => setTimeout(resolve)); } };
		const key = async (name, extra = {}) => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...extra })); await settle(); };
		const fold = async (view, name) => { [...view.target.querySelectorAll(".subdeck-toggle")].find(el => el.textContent.trim() === name).click(); await settle(); };
		const previewed = view => view.target.querySelector(".selected-card-container").textContent;
		beforeEach(() => { errors.length = 0; window.addEventListener("error", noted); return () => window.removeEventListener("error", noted); });

		it("Delete deletes it and moves on to the first card in the list, or in the deck when none is in the list", async () => {
			for (const [beside, next] of [[[card("m1", "t", 1, { marketplace_deck_instance_id: "t" })], "m1"], [[], "z1"]]) {
				const view = await open({ ...deckOf(), cards: [card("y1", "a", 1), card("z1", "a1", 1), ...beside] });
				await fold(view, "First");
				await key("Delete");
				settleModal(true);
				await settle();
				expect(view.deck.cards.map(entry => entry.id)).toEqual(["z1", ...beside.map(entry => entry.id)]);
				expect(previewed(view)).toContain(`Front ${next}`);
				expect(errors).toEqual([]);
				view.close();
			}
		})

		it("Ctrl+arrows leave it selected when every card is folded away", async () => {
			const view = await open({ ...deckOf(), cards: [card("y1", "a", 1), card("z1", "a1", 1)] });
			await fold(view, "First");
			for (const name of ["ArrowDown", "ArrowUp"]) await key(name, { ctrlKey: true });
			expect(previewed(view)).toContain("Front y1");
			await fold(view, "First");
			expect(view.row("y1").classList.contains("active")).toBe(true);
			expect(errors).toEqual([]);
			view.close();
		})
	})

	it("leaves the keyboard to a popup while one is open", async () => {
		const view = await open(deckOf());
		const host = document.createElement("div");
		document.body.append(host);
		const modals = mount(ModalHost, { target: host });
		const settle = async () => { for (let i = 0; i < 5; i++) { await tick(); await new Promise(resolve => setTimeout(resolve)); } };
		view.target.querySelector(".back-toggle").click();
		await settle();
		const press = name => {
			const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
			(host.querySelector(".actions button") ?? document.body).dispatchEvent(event);
			return event;
		};
		press("Delete");
		await settle();
		const asked = modalState.current;
		expect(asked.title).toBe("Delete card");
		expect(press(" ").defaultPrevented).toBe(false);
		press("e");
		press("Delete");
		await settle();
		expect(modalState.current).toBe(asked);
		expect(view.target.querySelector(".card-edit")).toBe(null);
		expect(view.target.querySelector(".show-btn").textContent).toBe("Show");
		settleModal(false);
		await settle();
		unmount(modals);
		host.remove();
		view.close();
	})

	it("shows an article as its page, typed Article, with no state", async () => {
		const article = card("p1", "deck", 1, {
			card_type: "article", state: null, stability: null, difficulty: null, reps: null,
			front: text("Front p1"), back: null
		});
		const view = await open({
			...deckOf(),
			decks: [{ id: "deck", name: "The deck", position: 1, parent_id: null, in_order: true }],
			cards: [article, card("x1", "deck", 2)]
		});
		const row = view.row("p1");
		expect(row.querySelector(".type-select").value).toBe("article");
		expect([...row.querySelectorAll(".type-select option")].map(option => option.textContent)).toEqual(["Basic", "Puzzle", "Article"]);
		// due as an unseen puzzle is, no reps, no FSRS state
		expect(row.children[3].textContent.trim()).toBe("new");
		expect(row.children[4].textContent.trim()).toBe("-");
		expect(row.children[5].textContent.trim()).toBe("-");
		// the first card is the one previewed: the page, not a card's two sides
		expect(view.target.querySelector(".selected-card-container article.article .body").textContent.trim()).toBe("Front p1");
		expect(view.target.querySelector(".selected-card-container .flashcard.card-surface")).toBe(null);
		view.close();
	})
})
