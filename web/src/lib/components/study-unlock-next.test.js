import { describe, it, expect, beforeEach, vi } from "vitest"
import { mount, unmount, tick } from "svelte"
import { createEmptyCard } from "ts-fsrs"
import { reactiveProps } from "./move-ref-click.svelte.js"

// Study is mounted outside the app: its page, its form helper, its modals and
// the server it reports to are stand-ins
vi.mock("$app/state", () => ({ page: { url: new URL("http://localhost/my-flashcards/deck/study"), params: {} } }));
vi.mock("$app/forms", () => ({ enhance: () => ({}) }));
vi.mock("$lib/cards.remote.js", () => ({
	updateCardStudyStateAndAddLog: vi.fn(async () => {}),
	markArticleRead: vi.fn(async () => {}),
	unlockDeck: vi.fn(async () => {}),
	logPractice: vi.fn(async () => {}),
	completeCramSession: vi.fn(async () => 1),
	updateCardContent: vi.fn(async () => {}),
	updateCardType: vi.fn(async () => {}),
	deleteCards: vi.fn(async () => {})
}));
vi.mock("$lib/modals.svelte.js", () => ({
	confirmModal: vi.fn(async () => true),
	modalState: { current: null },
	settleModal: () => {}
}));

const { default: Study } = await import("./Study.svelte");
const { unlockDeck } = await import("$lib/cards.remote.js");

// Out of cards with the next deck still locked: the usual congratulations,
// and a button that opens that one deck.

const text = words => [{ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] } }];
const card = (id, deck_id, position = 1) => ({
	...createEmptyCard(new Date(Date.now() - 1000)),
	id, deck_id, position, card_type: "basic", finished_at: null,
	front: text(`Question ${id}`), back: text(`Answer ${id}`)
});
const missed = (id, deck_id) => ({
	...card(id, deck_id), card_type: "tactic", state: null, reps: 0,
	last_review: new Date().toISOString(), due: new Date(Date.now() + 864e5).toISOString()
});

describe("study with the next deck locked", () => {
	beforeEach(() => {
		vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {}, length: 0, key: () => null });
		globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
		window.scrollTo = () => {};
		unlockDeck.mockClear();
	});

	const study = async in_order => {
		const target = document.createElement("div");
		document.body.append(target);
		const inside = (id, position) => ({ id, name: id.toUpperCase(), position, parent_id: "deck", in_order: true, unlocked: false });
		const deck = reactiveProps({
			id: "deck", name: "The deck", ancestors: [],
			decks: [{ id: "deck", name: "The deck", position: 1, parent_id: null, in_order }, inside("a", 1), inside("b", 2), inside("c", 3)],
			cards: [missed("1", "a"), ...(in_order ? [card("2", "b"), card("3", "c")] : [])]
		});
		const app = mount(Study, {
			target,
			context: new Map([["deck", deck], ["studyState", reactiveProps({ turnedCardId: null, cram: null })]])
		});
		await tick();
		return { target, button: () => [...target.querySelectorAll("button")].find(el => el.textContent.trim() === "Unlock next deck"), close: () => { unmount(app); target.remove(); } };
	}

	it("congratulates, and the button opens that deck only", async () => {
		const { target, button, close } = await study(true);
		expect(target.textContent).toContain("Congratulations you finished this deck for now!");
		expect(target.textContent.replace(/\s+/g, " ")).toContain("Current deck progression: Cards seen 100% | Cards in review state 0%");
		button().click();
		await vi.waitFor(() => expect(target.textContent).toContain("Question 2"));
		expect(unlockDeck.mock.calls).toEqual([[{ deckId: "b" }]]);
		expect(target.querySelector(".deck-counts .count.new").textContent.trim()).toBe("1");
		close();
	});

	it("says when it could not, and can be tried again", async () => {
		unlockDeck.mockRejectedValueOnce(new Error("offline"));
		const { target, button, close } = await study(true);
		button().click();
		await vi.waitFor(() => expect(target.textContent).toContain("Could not unlock the deck."));
		button().click();
		await vi.waitFor(() => expect(target.textContent).toContain("Question 2"));
		close();
	});

	it("has no button when every deck is open", async () => {
		const { target, button, close } = await study(false);
		expect(target.textContent).toContain("Congratulations you finished this deck for now!");
		expect(button()).toBe(undefined);
		close();
	});
});
