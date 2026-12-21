import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest"
import { mount, unmount, tick } from "svelte"
import { createEmptyCard } from "ts-fsrs"
import { reactiveProps } from "./move-ref-click.svelte.js"
import { replayMoves } from "$lib/board-utils.js"
import { keepUnchangedBoards } from "$lib/card-edits.svelte.js"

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
vi.mock("$lib/modals.svelte.js", () => ({ confirmModal: vi.fn(async () => true), modalState: { current: null }, settleModal: () => {} }));
const { default: Study } = await import("./Study.svelte");
const { default: Cards } = await import("./Cards.svelte");

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const LINE = ["d4", "d5", "c4", "e6", "Nc3"];
const board = () => ({ fen: START, moves: LINE, annotations: {}, solutionAnnotations: {}, orientation: "w", openAt: 1 });
const paragraph = words => ({ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] } });
const card = () => ({
	...createEmptyCard(new Date(Date.now() - 1000)),
	id: "c", deck_id: "deck", position: 1, card_type: "basic", finished_at: null, reps: 0,
	front: [paragraph("Play the line."), { type: "chessboards", content: [board()] }],
	back: [paragraph("The answer.")]
});
const deckOf = cards => ({
	id: "deck", name: "The deck", isMarketplace: false, ancestors: [],
	decks: [{ id: "deck", name: "The deck", position: 1, parent_id: null, in_order: true }],
	cards
});
const settle = async () => {
	for (let i = 0; i < 5; i++) {
		await tick();
		await new Promise(resolve => setTimeout(resolve, 0));
	}
};
const onScreen = target => target.querySelector(".flashcard .move-line .move-btn.current")?.textContent.trim() ?? null;
// the Browse preview's board
const previewed = target => target.querySelector(".preview-stack .move-line .move-btn.current")?.textContent.trim() ?? null;

beforeAll(() => {
	globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
	globalThis.AudioContext = class { constructor() { this.state = "running" } createBufferSource() { return { connect() {}, start() {} } } };
	window.scrollTo = () => {};
	Element.prototype.getAnimations ??= () => [];
	const lists = new WeakMap();
	SVGSVGElement.prototype.createSVGTransform ??= () => ({ setTranslate() {}, setScale() {}, setRotate() {} });
	if (!Object.getOwnPropertyDescriptor(SVGElement.prototype, "transform")) {
		Object.defineProperty(SVGElement.prototype, "transform", { get() {
			if (!lists.has(this)) { const items = []; lists.set(this, { baseVal: { get numberOfItems() { return items.length }, appendItem: t => (items.push(t), t), removeItem: i => items.splice(i, 1)[0], getItem: i => items[i], clear: () => { items.length = 0 } } }); }
			return lists.get(this);
		} });
	}
});
beforeEach(() => {
	const kept = new Map();
	vi.stubGlobal("localStorage", {
		getItem: key => kept.has(key) ? kept.get(key) : null, setItem: (key, value) => kept.set(key, String(value)),
		removeItem: key => kept.delete(key), clear: () => kept.clear(), key: i => [...kept.keys()][i] ?? null, get length() { return kept.size }
	});
});

describe("a card's board through an edit in Study", () => {
	const open = async () => {
		const target = document.createElement("div");
		document.body.append(target);
		const app = mount(Study, { target, context: new Map([["deck", reactiveProps(deckOf([card()]))], ["studyState", reactiveProps({ turnedCardId: null, cram: null })]]) });
		await settle();
		return {
			target,
			press: async label => { [...target.querySelectorAll("button")].find(el => el.textContent.trim().startsWith(label)).click(); await settle(); },
			key: async key => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); await settle(); },
			// the editor is loaded on the first edit
			edit: async () => {
				document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "e", bubbles: true }));
				for (let i = 0; i < 200 && !target.querySelector(".flashcard-edit .ProseMirror"); i++) await new Promise(resolve => setTimeout(resolve, 25));
				await settle();
			},
			step: async move => { [...target.querySelectorAll(".flashcard .move-line .move-btn")].find(el => el.textContent.trim() === move).click(); await settle(); },
			type: async words => { target.querySelector(".editor-wrap .text-area > .ProseMirror").editor.commands.insertContent(words); await settle(); },
			close: () => { unmount(app); target.remove(); }
		};
	};

	it("stays where it was left when text is put in before it", async () => {
		const deck = reactiveProps(deckOf([card()]));
		const target = document.createElement("div");
		document.body.append(target);
		const app = mount(Study, { target, context: new Map([["deck", deck], ["studyState", reactiveProps({ turnedCardId: null, cram: null })]]) });
		await settle();
		[...target.querySelectorAll(".flashcard .move-line .move-btn")].find(el => el.textContent.trim() === "c4").click();
		await settle();
		const studied = deck.cards[0];
		studied.front = keepUnchangedBoards(studied.front, [paragraph("Above."), ...JSON.parse(JSON.stringify(studied.front))]);
		await settle();
		expect(target.querySelector(".flashcard").textContent).toContain("Above.");
		expect(onScreen(target)).toBe("c4");
		unmount(app);
		target.remove();
	});

	it("is where it was left after Cancel, and after a Save that left the board as it was", async () => {
		const view = await open();
		await view.press("Show");
		await view.step("c4");
		expect(onScreen(view.target)).toBe("c4");

		await view.edit();
		expect(view.target.querySelector(".flashcard-edit")).not.toBe(null);
		// the page is laid out as for the editor alone, as the study card's
		// buttons are what the study page's own layout goes by
		expect(view.target.querySelector(".flashcard-btn-row")).toBe(null);
		await view.press("Cancel");
		expect(onScreen(view.target)).toBe("c4");
		expect(view.target.querySelector(".flashcard-btn-row")).not.toBe(null);

		await view.edit();
		await view.type(" Now.");
		await view.press("Save");
		expect(view.target.querySelector(".flashcard").textContent).toContain("Now.");
		expect(onScreen(view.target)).toBe("c4");
		view.close();
	});
});

describe("a card's board through an edit in Browse", () => {
	it("is where it was left after Cancel, and after a Save that left the board as it was", async () => {
		const target = document.createElement("div");
		document.body.append(target);
		const app = mount(Cards, { target, context: new Map([["deck", reactiveProps(deckOf([card()]))], ["cardDrafts", reactiveProps({})]]) });
		await settle();
		const press = async label => { [...target.querySelectorAll("button")].find(el => el.textContent.trim().startsWith(label)).click(); await settle(); };
		const step = async move => { [...target.querySelectorAll(".preview-stack .move-line .move-btn")].find(el => el.textContent.trim() === move).click(); await settle(); };
		await step("c4");
		expect(previewed(target)).toBe("c4");

		await press("Edit card");
		expect(target.querySelector(".card-edit")).not.toBe(null);
		await press("Cancel");
		expect(previewed(target)).toBe("c4");

		await press("Edit card");
		target.querySelector(".card-edit .ProseMirror").editor.commands.insertContent(" Now.");
		await settle();
		await press("Save");
		expect(target.querySelector(".preview-stack").textContent).toContain("Now.");
		expect(previewed(target)).toBe("c4");
		unmount(app);
		target.remove();
	});
});

describe("keeping a card's unchanged boards on Save", () => {
	it("keeps each board that is as it was, and takes the new one where it changed", () => {
		const before = [paragraph("A"), { type: "chessboards", content: [board(), { ...board(), openAt: 2 }] }];
		const saved = JSON.parse(JSON.stringify(before));
		saved[0] = paragraph("B");
		saved[1].content[1].moves = ["e4"];
		const kept = keepUnchangedBoards(before, saved);
		expect(kept[0]).toEqual(paragraph("B"));
		expect(kept[1].content[0]).toBe(before[1].content[0]);
		expect(kept[1].content[1]).toBe(saved[1].content[1]);
	});

	it("counts a board as it was when only an empty layer was left out of the saved one", () => {
		const before = [{ type: "chessboards", content: [board()] }];
		const { solutionAnnotations, ...stored } = board();
		const kept = keepUnchangedBoards(before, [{ type: "chessboards", content: [stored] }]);
		expect(kept[0].content[0]).toBe(before[0].content[0]);
	});

	it("matches boards by their order, so text put in or taken out around them leaves them as they were", () => {
		const before = [{ type: "chessboards", content: [board()] }, paragraph("A"), { type: "chessboards", content: [{ ...board(), openAt: 2 }] }];
		const saved = [paragraph("New"), { type: "chessboards", content: [board()] }, { type: "chessboards", content: [{ ...board(), openAt: 2 }] }];
		const kept = keepUnchangedBoards(before, saved);
		expect(kept[1].content[0]).toBe(before[0].content[0]);
		expect(kept[2].content[0]).toBe(before[2].content[0]);
	});
});
