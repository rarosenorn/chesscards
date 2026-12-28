// @vitest-environment node
import { it, expect, vi } from "vitest"
import { render } from "svelte/server"

vi.mock("$app/state", () => ({ page: { url: new URL("http://localhost/my-flashcards/own/study"), params: { id: "own" } } }));
vi.mock("$app/forms", () => ({ enhance: () => ({}) }));
vi.mock("$lib/cards.remote.js", () => ({
	updateCardStudyStateAndAddLog: vi.fn(), markArticleRead: vi.fn(), logPractice: vi.fn(),
	completeCramSession: vi.fn(), updateCardContent: vi.fn(), updateCardType: vi.fn(), deleteCards: vi.fn()
}));

const { default: Study } = await import("./Study.svelte");

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const review = (id, words) => ({
	id, deck_id: "deck", position: 1, card_type: "basic", finished_at: null,
	state: 2, reps: 3, lapses: 0, stability: 10, difficulty: 5, elapsed_days: 3, scheduled_days: 3, learning_steps: 0,
	last_review: new Date(Date.now() - 4 * 864e5).toISOString(), due: new Date(Date.now() - 864e5).toISOString(),
	front: [
		{ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] } },
		{ type: "chessboards", content: [{ fen: START, moves: ["d4", "d5"], orientation: "b", openAt: 1, solutionFrom: 1, interactive: true }] }
	],
	back: []
});

it("the server renders the study page without a card", () => {
	const deck = {
		id: "deck", name: "Deck", inOrder: true, intro: null, ancestors: [],
		decks: [{ id: "deck", name: "Deck", position: 1, parent_id: null, in_order: true, intro: null }],
		cards: [review("a", "First card"), review("b", "Second card"), review("c", "Third card")]
	};
	const { body } = render(Study, {
		context: new Map([["deck", deck], ["studyState", { turnedCardId: null, cram: null, played: null }]])
	});
	expect(body.replace(/<[^>]*>/g, "")).toContain("Zen");
	expect(body).not.toContain("text-block");
	expect(body).not.toMatch(/(First|Second|Third) card/);
});
