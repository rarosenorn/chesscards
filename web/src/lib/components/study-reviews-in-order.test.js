import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import { mount, unmount, tick } from "svelte"
import { createEmptyCard } from "ts-fsrs"
import { reactiveProps } from "./move-ref-click.svelte.js"

vi.mock("$app/state", () => ({ page: { url: new URL("http://localhost/my-flashcards/deck/study"), params: {} } }));
vi.mock("$app/forms", () => ({ enhance: () => ({}) }));
vi.mock("$lib/cards.remote.js", () => ({
	updateCardStudyStateAndAddLog: vi.fn(async () => {}),
	logPractice: vi.fn(async () => {}),
	completeCramSession: vi.fn(async () => 1),
	updateCardContent: vi.fn(async () => {}),
	updateCardType: vi.fn(async () => {}),
	deleteCards: vi.fn(async () => {})
}));

const { default: Study } = await import("./Study.svelte");

// Cards due for review come shuffled, or in order, by each deck's own review
// order (reviewRanks, lib/deck-tree.js).

const text = words => [{ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] } }];
// a card on a real schedule, due since yesterday
const due = (id, deck_id, position) => ({
	...createEmptyCard(new Date(Date.now() - 6 * 864e5)),
	state: 2, reps: 3, stability: 5, difficulty: 5, scheduled_days: 5,
	due: new Date(Date.now() - 864e5), last_review: new Date(Date.now() - 6 * 864e5),
	id, deck_id, position, card_type: "basic", finished_at: null,
	front: text(`Question ${id}`), back: text(`Answer ${id}`)
});
const deckOf = ({ reviewsInOrder, inOrder = true, inside = reviewsInOrder }) => ({
	id: "deck", name: "The deck", inOrder, intro: null, ancestors: [],
	decks: [
		{ id: "deck", name: "The deck", position: 1, parent_id: null, in_order: inOrder, reviews_in_order: reviewsInOrder, intro: null },
		{ id: "a", name: "First", position: 1, parent_id: "deck", in_order: true, reviews_in_order: inside, intro: null },
		{ id: "b", name: "Second", position: 2, parent_id: "deck", in_order: true, reviews_in_order: inside, intro: null }
	],
	cards: [due("a1", "a", 1), due("a2", "a", 2), due("b1", "b", 1), due("b2", "b", 2)]
});

describe("due cards", () => {
	beforeEach(() => {
		const kept = new Map();
		vi.stubGlobal("localStorage", {
			getItem: key => kept.get(key) ?? null,
			setItem: (key, value) => { kept.set(key, String(value)) },
			removeItem: key => { kept.delete(key) },
			get length() { return kept.size },
			key: index => [...kept.keys()][index] ?? null
		});
		globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
		globalThis.AudioContext = class { constructor() { this.state = "running" } createBufferSource() { return { connect() {}, start() {} } } };
		window.scrollTo = () => {};
	});
	afterEach(() => vi.restoreAllMocks());

	// every question in the order it comes up, each graded Good
	const session = async deck => {
		const target = document.createElement("div");
		document.body.append(target);
		const app = mount(Study, {
			target,
			context: new Map([["deck", reactiveProps(deck)], ["studyState", reactiveProps({ turnedCardId: null, cram: null, played: null })]])
		});
		await tick();
		const key = async key => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); await tick(); };
		const seen = [];
		for (let question; (question = target.querySelector(".flashcard.card-surface .text-block")?.textContent.trim()); ) {
			seen.push(question.replace("Question ", ""));
			await key(" ");
			await key("3");
		}
		unmount(app);
		target.remove();
		return seen;
	}

	it("come in the deck's order where it takes them in order", async () => {
		expect(await session(deckOf({ reviewsInOrder: true }))).toEqual(["a1", "a2", "b1", "b2"]);
	})

	it("come one deck after the other where the decks inside are all open too", async () => {
		expect(await session(deckOf({ reviewsInOrder: true, inOrder: false }))).toEqual(["a1", "a2", "b1", "b2"]);
	})

	it("of decks in order inside a random one are drawn from each at random, each deck's in its order", async () => {
		// drawn for a1, a2, b1, b2 as they are first ranked
		const draws = [0.1, 0.6, 0.3, 0.8];
		vi.spyOn(Math, "random").mockImplementation(() => draws.shift() ?? 0.5);
		expect(await session(deckOf({ reviewsInOrder: false, inside: true }))).toEqual(["a1", "b1", "a2", "b2"]);
	})

	// a card left on its 10m learning step, graded `ago` ms back
	const learning = (card, ago) => ({
		...card, state: 1, reps: 1, stability: 2, difficulty: 5, scheduled_days: 0, learning_steps: 1,
		last_review: new Date(Date.now() - ago), due: new Date(Date.now() - ago + 10 * 6e4)
	});
	const withA2 = (deck, ago) => ({ ...deck, cards: deck.cards.map(card => card.id === "a2" ? learning(card, ago) : card) });

	it("take a learning card left from an earlier day in its place where they come in order", async () => {
		expect((await session(withA2(deckOf({ reviewsInOrder: true }), 2 * 864e5))).slice(0, 3)).toEqual(["a1", "a2", "b1"]);
	})

	it("still follow a learning card stepped today", async () => {
		expect((await session(withA2(deckOf({ reviewsInOrder: true }), 15 * 6e4)))[0]).toEqual("a2");
	})

	it("follow a learning card from an earlier day where they come shuffled", async () => {
		expect((await session(withA2(deckOf({ reviewsInOrder: false }), 2 * 864e5)))[0]).toEqual("a2");
	})

	it("come shuffled otherwise", async () => {
		let next = 9;
		vi.spyOn(Math, "random").mockImplementation(() => next-- / 100);
		const order = await session(deckOf({ reviewsInOrder: false }));
		expect(order).toHaveLength(4);
		expect(order).not.toEqual(["a1", "a2", "b1", "b2"]);
	})
})
