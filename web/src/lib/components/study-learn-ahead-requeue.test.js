import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import { mount, unmount, tick } from "svelte"
import { createEmptyCard } from "ts-fsrs"
import { reactiveProps } from "./move-ref-click.svelte.js"
import { startCram, takeNext } from "$lib/cram.js"
import { dayEnd } from "$lib/rollover.js"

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

// A learning card answered with nothing else owed, that would come straight
// back, waits behind the next learning card within learn-ahead, as Anki's
// requeue_learning_entry has it; with no such card it comes straight back.

const text = words => [{ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] } }];
// a card on its first learning step, due `inMs` from now
const learning = (id, inMs) => ({
	...createEmptyCard(new Date(Date.now() - 6e5)),
	state: 1, reps: 1, stability: 2, difficulty: 5, scheduled_days: 0, learning_steps: 0,
	last_review: new Date(Date.now() - 6e5), due: new Date(Date.now() + inMs),
	id, deck_id: "deck", position: 1, card_type: "basic", finished_at: null,
	front: text(`Question ${id}`), back: text(`Answer ${id}`)
});
const deckOf = cards => ({
	id: "deck", name: "The deck", inOrder: true, reviewsInOrder: false, intro: null, ancestors: [],
	decks: [{ id: "deck", name: "The deck", position: 1, parent_id: null, in_order: true, intro: null }],
	cards
});

describe("a learning card answered Again with nothing else due", () => {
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

	// the questions in the order they come up, the first graded Again and
	// the rest Good, `count` of them
	const session = async (deck, count) => {
		const target = document.createElement("div");
		document.body.append(target);
		const app = mount(Study, {
			target,
			context: new Map([["deck", reactiveProps(deck)], ["studyState", reactiveProps({ turnedCardId: null, cram: null, played: null })]])
		});
		await tick();
		const key = async key => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); await tick(); };
		const seen = [];
		for (let question; seen.length < count && (question = target.querySelector(".flashcard.card-surface .text-block")?.textContent.trim()); ) {
			seen.push(question.replace("Question ", ""));
			await key(" ");
			await key(seen.length === 1 ? "1" : "3");
		}
		unmount(app);
		target.remove();
		return seen;
	}

	it("waits behind another learning card within learn-ahead", async () => {
		expect(await session(deckOf([learning("a", -6e4), learning("b", 5 * 6e4)]), 3)).toEqual(["a", "b", "a"]);
	})

	it("comes straight back when it is the only one", async () => {
		expect(await session(deckOf([learning("a", -6e4)]), 2)).toEqual(["a", "a"]);
	})

	it("comes straight back when the other is past learn-ahead", async () => {
		expect(await session(deckOf([learning("a", -6e4), learning("b", 30 * 6e4)]), 2)).toEqual(["a", "a"]);
	})

	it("leaves a review due later today due now", async () => {
		const review = {
			...learning("r", 0), state: 2, reps: 5, scheduled_days: 10, learning_steps: 0,
			last_review: new Date(Date.now() - 10 * 864e5),
			due: new Date(Math.min(Date.now() + 6e4, dayEnd(Date.now()) - 1000))
		};
		expect(await session(deckOf([review]), 1)).toEqual(["r"]);
	})

	it("is queued afresh when a cram grades it", async () => {
		const deck = reactiveProps(deckOf([learning("a", -6e4), learning("b", 5 * 6e4)]));
		const studyState = reactiveProps({ turnedCardId: null, cram: null, played: null });
		const target = document.createElement("div");
		document.body.append(target);
		const app = mount(Study, { target, context: new Map([["deck", deck], ["studyState", studyState]]) });
		await tick();
		const key = async key => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); await tick(); };
		const shown = () => target.querySelector(".flashcard.card-surface .text-block")?.textContent.trim().replace("Question ", "");
		await key(" ");
		await key("1");
		expect(shown()).toBe("b");
		const cram = { scopeKey: "deck", ...startCram([deck.cards[1], deck.cards[0]], { order: "in-order", counts: true }) };
		takeNext(cram, Date.now());
		studyState.cram = cram;
		await tick();
		expect(shown()).toBe("b");
		await key(" ");
		await key("3");
		expect(shown()).toBe("a");
		await key(" ");
		await key("1");
		studyState.cram = null;
		await tick();
		expect(shown()).toBe("b");
		unmount(app);
		target.remove();
	})
})
