import { describe, it, expect, vi } from "vitest"
import { mount, unmount, tick } from "svelte"
import { createEmptyCard } from "ts-fsrs"
import { reactiveProps } from "./move-ref-click.svelte.js"

vi.mock("$app/state", () => ({ page: { url: new URL("http://localhost/my-flashcards/deck/study"), params: { id: "deck" } } }));
vi.mock("$app/forms", () => ({ enhance: () => ({}) }));
vi.mock("$lib/cards.remote.js", () => ({
	updateCardStudyStateAndAddLog: vi.fn(async () => {}),
	markArticleRead: vi.fn(async () => {}),
	logPractice: vi.fn(async () => {}),
	completeCramSession: vi.fn(async () => 1),
	updateCardContent: vi.fn(async () => {}),
	updateCardType: vi.fn(async () => {}),
	deleteCards: vi.fn(async () => {})
}));
vi.mock("$lib/modals.svelte.js", () => ({ confirmModal: vi.fn(async () => true), modalState: { current: null }, settleModal: () => {} }));
// offline, or a tab left open over a release: the editor's code cannot be had
vi.mock("$lib/components/CardBlockEdit.svelte", () => { throw new Error("Failed to fetch dynamically imported module") });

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

const { default: Study } = await import("./Study.svelte");

const text = words => [{ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] } }];
const card = (id, position) => ({
	...createEmptyCard(new Date(Date.now() - 1000)),
	id, deck_id: "deck", position, card_type: "basic", finished_at: null, front: text(`Front ${id}`), back: text(`Back ${id}`)
});

describe("an edit left open in Study, when the editor cannot load", () => {
	it("leaves study going as usual, and the edit kept", async () => {
		kept.set("chesscards:card-edits:study:deck:two", JSON.stringify({ cardType: "basic", front: null, back: null }));
		kept.set("chesscards:card-edits:study:deck", "two");
		const target = document.createElement("div");
		document.body.append(target);
		const deck = reactiveProps({
			id: "deck", name: "The deck", isMarketplace: false, ancestors: [],
			decks: [{ id: "deck", name: "The deck", position: 1, parent_id: null, in_order: true }],
			cards: [card("one", 1), card("two", 2)]
		});
		const app = mount(Study, { target, context: new Map([["deck", deck], ["studyState", reactiveProps({ turnedCardId: null, cram: null })]]) });
		for (let i = 0; i < 5; i++) { await tick(); await new Promise(resolve => setTimeout(resolve, 0)); }
		const question = () => target.querySelector(".flashcard.card-surface .text-block")?.textContent.trim() ?? null;
		expect(question()).toBe("Front one");
		document.body.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
		await tick();
		expect(target.querySelectorAll(".flashcard.card-surface .text-block").length).toBe(2);
		expect(kept.has("chesscards:card-edits:study:deck:two")).toBe(true);
		unmount(app);
		target.remove();
	});
});
