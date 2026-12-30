import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest"
import { mount, unmount, tick } from "svelte"
import { createEmptyCard } from "ts-fsrs"
import { reactiveProps } from "./move-ref-click.svelte.js"

vi.mock("$app/state", () => ({ page: { url: new URL("http://localhost/my-flashcards/deck/study"), params: { id: "deck" } } }));
vi.mock("$app/forms", () => ({ enhance: () => ({}) }));
vi.mock("$lib/deck.remote.js", () => ({ moveCards: vi.fn(), listDecks: vi.fn(async () => []), copyCards: vi.fn() }));
vi.mock("$lib/cards.remote.js", () => ({
	updateCardStudyStateAndAddLog: vi.fn(async () => {}),
	markArticleRead: vi.fn(async () => {}),
	logPractice: vi.fn(async () => {}),
	completeCramSession: vi.fn(async () => 1),
	updateCardContent: vi.fn(async () => {}),
	updateCardType: vi.fn(async ({ cardType }) => ({ card_type: cardType })),
	deleteCards: vi.fn(async () => {})
}));
vi.mock("$lib/modals.svelte.js", () => ({
	confirmModal: vi.fn(async () => true),
	modalState: { current: null },
	settleModal: () => {}
}));

const { default: Study } = await import("./Study.svelte");
const { default: Cards } = await import("./Cards.svelte");
const { updateCardContent, updateCardType } = await import("$lib/cards.remote.js");

const text = words => [{ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] } }];
const card = (id, position, extra = {}) => ({
	...createEmptyCard(new Date(Date.now() - 1000)),
	id, deck_id: "a", position, card_type: "basic", finished_at: null,
	front: text(`Front ${id}`), back: text(`Back ${id}`), ...extra
});
const deckOf = (id, cards) => ({
	id, name: "The deck", isMarketplace: false, ancestors: [],
	decks: [
		{ id, name: "The deck", position: 1, parent_id: null, in_order: true },
		{ id: "a", name: "First", position: 1, parent_id: id, in_order: true }
	],
	cards
});

beforeAll(() => {
	const kept = new Map();
	vi.stubGlobal("localStorage", {
		getItem: key => kept.has(key) ? kept.get(key) : null,
		setItem: (key, value) => kept.set(key, String(value)),
		removeItem: key => kept.delete(key),
		clear: () => kept.clear(),
		key: i => [...kept.keys()][i] ?? null,
		get length() { return kept.size }
	});
	globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
	globalThis.AudioContext = class { constructor() { this.state = "running" } createBufferSource() { return { connect() {}, start() {} } } };
	window.scrollTo = () => {};
	Element.prototype.getAnimations ??= () => [];
});
beforeEach(() => {
	localStorage.clear();
	updateCardContent.mockClear();
	updateCardType.mockClear();
});

// a reload: nothing in memory for the deck, only what the browser kept, here
// copied over to a deck this module has not opened yet
const reloadAs = (place, from, to) => {
	const prefix = `chesscards:card-edits:${place}:${from}`;
	for (const key of Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))) {
		if (key === prefix || key.startsWith(prefix + ":")) localStorage.setItem(key.replace(prefix, `chesscards:card-edits:${place}:${to}`), localStorage.getItem(key));
	}
}
const keptUnder = (place, deckId) => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
	.filter(key => key.startsWith(`chesscards:card-edits:${place}:${deckId}`));

const settle = async () => {
	for (let i = 0; i < 5; i++) {
		await tick();
		await new Promise(resolve => setTimeout(resolve, 0));
	}
}

const open = async (Component, deck, context = {}) => {
	const target = document.createElement("div");
	document.body.append(target);
	const app = mount(Component, { target, context: new Map([["deck", deck], ...Object.entries(context)]) });
	await settle();
	const button = label => [...target.querySelectorAll("button")].find(el => el.textContent.trim().startsWith(label));
	const front = () => target.querySelector(".editor-wrap .text-area > .ProseMirror")?.editor ?? null;
	return {
		target,
		button,
		editing: () => front()?.getText() ?? null,
		type: async words => { front().commands.insertContent(words); await settle(); },
		chosenType: () => target.querySelector(".type-segments [aria-checked='true']")?.textContent.trim().split(/\s/)[0] ?? null,
		press: async label => { button(label).click(); await settle(); },
		key: async key => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); await settle(); },
		close: () => { unmount(app); target.remove(); }
	};
}

describe("an edit in Study", () => {
	const study = deck => open(Study, deck, { studyState: reactiveProps({ turnedCardId: null, cram: null }) });
	const question = view => view.target.querySelector(".flashcard.card-surface .text-block")?.textContent.trim() ?? null;

	it("is open again on coming back, on the card being edited, even with another card up first", async () => {
		const deck = reactiveProps(deckOf("deck", [card("one", 1), card("two", 2)]));
		let view = await study(deck);
		expect(question(view)).toBe("Front one");
		await view.key("e");
		await view.type(" edited");
		await view.press("Puzzle");
		view.close();

		deck.cards.find(c => c.id === "one").position = 3;
		view = await study(deck);
		expect(view.editing()).toBe("Front one edited");
		expect(view.chosenType()).toBe("Puzzle");

		await view.press("Cancel");
		expect(view.editing()).toBe(null);
		expect(question(view)).toBe("Front two");
		view.close();
		view = await study(deck);
		expect(view.editing()).toBe(null);
		view.close();
	});

	it("survives a reload, and Save writes it and closes it for good", async () => {
		const deck = reactiveProps(deckOf("deck", [card("one", 1)]));
		let view = await study(deck);
		await view.key("e");
		await view.type(" edited");
		await view.press("Puzzle");
		view.close();

		reloadAs("study", "deck", "reloaded");
		const reloaded = reactiveProps(deckOf("reloaded", [card("one", 1)]));
		view = await study(reloaded);
		expect(view.editing()).toBe("Front one edited");
		expect(view.chosenType()).toBe("Puzzle");

		await view.press("Save");
		expect(updateCardContent).toHaveBeenCalledOnce();
		expect(updateCardType).toHaveBeenCalledWith({ cardId: "one", cardType: "puzzle" });
		expect(view.editing()).toBe(null);
		expect(keptUnder("study", "reloaded")).toEqual([]);
		view.close();
	});

	it("is let go when its card has been deleted meanwhile", async () => {
		const deck = reactiveProps(deckOf("gone", [card("one", 1), card("two", 2)]));
		let view = await study(deck);
		await view.key("e");
		await view.type(" edited");
		view.close();

		deck.cards = deck.cards.filter(c => c.id !== "one");
		view = await study(deck);
		expect(view.editing()).toBe(null);
		expect(question(view)).toBe("Front two");
		expect(keptUnder("study", "gone")).toEqual([]);
		view.close();
	});

	it("does not start on an article, nor carry over to the card after it", async () => {
		const article = card("page", 1, { card_type: "article", back: null, state: null, last_review: null });
		const deck = reactiveProps(deckOf("articles", [article, card("one", 2)]));
		const view = await study(deck);
		await view.key("e");
		expect(view.editing()).toBe(null);
		await view.press("Continue");
		expect(question(view)).toBe("Front one");
		expect(view.editing()).toBe(null);
		view.close();
	});
});

describe("an edit in Browse", () => {
	const browse = (deck, drafts = reactiveProps({})) => open(Cards, deck, { cardDrafts: drafts });
	const select = async (view, id) => {
		view.target.querySelector(`tr[data-card-row="${id}"]`).dispatchEvent(new MouseEvent("mousedown", { button: 0, bubbles: true }));
		window.dispatchEvent(new MouseEvent("mouseup", {}));
		await settle();
	}

	it("stays with its own card while others are selected and edited", async () => {
		const deck = reactiveProps(deckOf("browse-own", [card("x1", 1), card("x2", 2)]));
		const view = await browse(deck);
		await view.press("Edit card");
		await view.type(" one");
		await select(view, "x2");
		expect(view.editing()).toBe(null);
		await view.press("Edit card");
		await view.type(" two");
		await select(view, "x1");
		expect(view.editing()).toBe("Front x1 one");
		await select(view, "x2");
		expect(view.editing()).toBe("Front x2 two");
		view.close();
	});

	it("is open again on the card last edited after leaving the deck or a reload", async () => {
		const deck = reactiveProps(deckOf("browse-back", [card("x1", 1), card("x2", 2), card("x3", 3)]));
		let view = await browse(deck);
		await select(view, "x2");
		await view.press("Edit card");
		await view.type(" edited");
		await view.press("Puzzle");
		view.close();

		view = await browse(deck);
		expect(view.editing()).toBe("Front x2 edited");
		expect(view.chosenType()).toBe("Puzzle");
		view.close();

		reloadAs("browse", "browse-back", "browse-reloaded");
		view = await browse(reactiveProps(deckOf("browse-reloaded", [card("x1", 1), card("x2", 2), card("x3", 3)])));
		expect(view.editing()).toBe("Front x2 edited");
		await view.press("Cancel");
		expect(view.editing()).toBe(null);
		expect(keptUnder("browse", "browse-reloaded")).toEqual([]);
		view.close();
	});

	it("goes with its card when the card is deleted", async () => {
		const deck = reactiveProps(deckOf("browse-delete", [card("x1", 1), card("x2", 2), card("x3", 3)]));
		const view = await browse(deck);
		await view.press("Edit card");
		await view.type(" edited");
		await select(view, "x1");
		view.target.querySelector('tr[data-card-row="x2"]').dispatchEvent(new MouseEvent("mousedown", { button: 0, ctrlKey: true, bubbles: true }));
		window.dispatchEvent(new MouseEvent("mouseup", {}));
		await settle();
		await view.key("Delete");
		expect(deck.cards.map(c => c.id)).toEqual(["x3"]);
		expect(keptUnder("browse", "browse-delete")).toEqual([]);
		view.close();
	});
});

describe("the Delete key in Browse with the card in its editor", () => {
	it("deletes the card, but from the card's text or a board in it only what is there", async () => {
		const deck = reactiveProps(deckOf("browse-delete-key", [card("x1", 1), card("x2", 2)]));
		const view = await open(Cards, deck, { cardDrafts: reactiveProps({}) });
		await view.press("Edit card");
		const text = view.target.querySelector(".editor-wrap .ProseMirror");
		const inBoard = text.appendChild(document.createElement("button"));
		for (const el of [text, inBoard]) {
			Object.defineProperty(el, "isContentEditable", { value: el === text });
			el.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true }));
			await settle();
			expect(deck.cards).toHaveLength(2);
		}
		inBoard.remove();
		await view.key("Delete");
		expect(deck.cards.map(c => c.id)).toEqual(["x2"]);
		expect(view.editing()).toBe(null);
		expect(keptUnder("browse", "browse-delete-key")).toEqual([]);
		view.close();
	});
});

describe("Study's edit kept in the browser", () => {
	const doc = words => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] });

	it("keeps only the last edit for Study, when another tab left one beside it", async () => {
		localStorage.setItem("chesscards:card-edits:study:one-at-a-time:one", JSON.stringify({ cardType: "basic", front: doc("Front one edited"), back: null }));
		localStorage.setItem("chesscards:card-edits:study:one-at-a-time:two", JSON.stringify({ cardType: "basic", front: doc("Front two edited"), back: null }));
		localStorage.setItem("chesscards:card-edits:study:one-at-a-time", "two");
		const view = await open(Study, reactiveProps(deckOf("one-at-a-time", [card("one", 1), card("two", 2)])), { studyState: reactiveProps({ turnedCardId: null, cram: null }) });
		expect(view.editing()).toBe("Front two edited");
		expect(keptUnder("study", "one-at-a-time").sort()).toEqual(["chesscards:card-edits:study:one-at-a-time", "chesscards:card-edits:study:one-at-a-time:two"]);
		view.close();
	});
});
