import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest"
import { mount, unmount, tick } from "svelte"
import { createEmptyCard } from "ts-fsrs"
import { reactiveProps } from "./move-ref-click.svelte.js"

vi.mock("$app/state", () => ({ page: { url: new URL("http://localhost/my-flashcards/deck/study-1"), params: { id: "deck" } } }));
vi.mock("$app/forms", () => ({ enhance: () => ({}) }));
const remote = vi.hoisted(() => ({
	updateCardStudyStateAndAddLog: vi.fn(async () => {}),
	markArticleRead: vi.fn(async () => {}),
	logPractice: vi.fn(async () => {}),
	completeCramSession: vi.fn(async () => 1),
	updateCardContent: vi.fn(async () => {}),
	updateCardType: vi.fn(async () => {}),
	deleteCards: vi.fn(async () => {})
}));
vi.mock("$lib/cards.remote.js", () => remote);

const { default: Study } = await import("./Study.svelte");

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const paragraph = text => ({ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] } });
const boardsOf = n => ({ type: "chessboards", content: Array.from({ length: n }, () => ({ fen: START, moves: ["e4", "e5"], annotations: {}, solutionAnnotations: {}, orientation: "w", solutionFrom: 1 })) });
const cardOf = (id, front, back) => ({
	...createEmptyCard(new Date(Date.now() - 1000)),
	id, deck_id: "deck", position: 1, card_type: "basic", finished_at: null, reps: 0, front, back
});
const deckOf = cards => ({
	id: "deck", name: "The deck", inOrder: true, intro: null, ancestors: [], tree: [{ id: "deck", name: "The deck", level: 0 }],
	decks: [{ id: "deck", name: "The deck", position: 1, parent_id: null, in_order: true, intro: null }],
	cards
});

const settle = async () => { for (let i = 0; i < 4; i++) { await tick(); await new Promise(resolve => setTimeout(resolve)); } };

const open = async cards => {
	const target = document.createElement("div");
	document.body.append(target);
	const app = mount(Study, {
		target,
		props: { full: true },
		context: new Map([["deck", reactiveProps(deckOf(cards))], ["studyState", reactiveProps({ turnedCardId: null, cram: null, played: null })]])
	});
	await settle();
	const button = label => [...target.querySelectorAll("button")].find(b => b.textContent.trim() === label);
	return {
		target,
		page: () => target.querySelector(".study-full"),
		button,
		click: async label => { button(label).click(); await settle(); },
		close: () => { unmount(app); target.remove(); }
	};
}

describe("Study 1", () => {
	beforeAll(() => {
		globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
		globalThis.AudioContext = class { constructor() { this.state = "running" } createBufferSource() { return { connect() {}, start() {} } } };
		window.scrollTo = () => {};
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
			getItem: key => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, String(value)) },
			removeItem: key => { kept.delete(key) }, get length() { return kept.size }, key: index => [...kept.keys()][index] ?? null
		});
	});

	it("puts the question on top, the board in the middle and the grade row below, with no card", async () => {
		const view = await open([cardOf("a", [paragraph("What does White play?"), boardsOf(1)], [paragraph("The Italian.")])]);
		const full = view.page();
		expect(full).not.toBeNull();
		expect(view.target.querySelector(".flashcard")).toBeNull();
		expect(full.querySelector(".full-question").textContent).toContain("What does White play?");
		expect(full.querySelectorAll(".full-boards .full-board")).toHaveLength(1);
		expect(full.querySelectorAll(".full-board svg").length).toBeGreaterThan(0);
		expect(full.querySelector(".card-actions .flashcard-btn-row")).not.toBeNull();
		expect(full.querySelector(".full-back").textContent.trim()).toBe("");
		expect(full.querySelector(".page-btns")).not.toBeNull();
		view.close();
	})

	it("shows the back beside the boards on Show, grades, and moves to the next card", async () => {
		const view = await open([
			cardOf("a", [paragraph("First?"), boardsOf(1)], [paragraph("First answer.")]),
			cardOf("b", [paragraph("Second?"), boardsOf(1)], [paragraph("Second answer.")])
		]);
		await view.click("Show");
		expect(view.page().querySelector(".full-back").textContent).toContain("First answer.");
		expect(view.page().querySelector(".full-question").textContent).toContain("First?");
		await view.click("Good");
		expect(remote.updateCardStudyStateAndAddLog).toHaveBeenCalled();
		expect(view.page().querySelector(".full-question").textContent).toContain("Second?");
		expect(view.page().querySelector(".full-back").textContent.trim()).toBe("");
		view.close();
	})

	it("sets a block of two boards side by side, numbered", async () => {
		const view = await open([cardOf("a", [paragraph("Compare."), boardsOf(2)], [paragraph("Answer.")])]);
		const row = view.page().querySelector(".full-board-row");
		expect(row.style.getPropertyValue("--n")).toBe("2");
		expect(row.querySelectorAll(".full-board")).toHaveLength(2);
		view.close();
	})

	it("puts the back under the question when the front has no board", async () => {
		const view = await open([cardOf("a", [paragraph("Name the opening after 1.e4 c5.")], [paragraph("The Sicilian.")])]);
		expect(view.page().classList.contains("stacked")).toBe(true);
		expect(view.page().querySelector(".full-boards")).toBeNull();
		await view.click("Show");
		expect(view.page().querySelector(".full-back").textContent).toContain("The Sicilian.");
		view.close();
	})
})
