import { describe, it, expect, vi } from "vitest"

// Requesting to publish a deck: a refusal is the author's to read, a
// database error's own words are not
const createUploadRequest = vi.hoisted(() => vi.fn());
vi.mock("$lib/server/marketplace.js", () => ({ createUploadRequest, themes: ["opening"] }));
vi.mock("$lib/server/decks.js", () => ({}));
vi.mock("$lib/server/payments.js", () => ({ AUTHOR_TERMS_VERSION: 1 }));

const { actions } = await import("./+page.server.js");

const post = () => {
	const body = new FormData();
	for (const [name, value] of Object.entries({
		name: "Alpha", theme: "opening", price: "0",
		description: JSON.stringify([{ type: "chessboards", content: [{}] }]),
		previewCardIds: "[]"
	})) body.set(name, value);
	return Object.values(actions)[0]({ request: new Request("http://localhost/x", { method: "POST", body }), locals: { userId: "me" }, params: { id: "d" } });
};

describe("Requesting to publish", () => {
	it("shows a refusal, and not a database error", async () => {
		createUploadRequest.mockRejectedValue(Object.assign(new Error("Deck has no cards"), { refusal: true }));
		expect((await post()).data.errors).toEqual(["Deck has no cards"]);
		createUploadRequest.mockRejectedValue(new Error('relation "decks" does not exist'));
		await expect(post()).rejects.toThrow("relation");
	});
});
