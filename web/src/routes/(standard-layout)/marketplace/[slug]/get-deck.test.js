import { describe, it, expect, vi, beforeEach } from "vitest"

// Get on a marketplace deck's page: the author whose deck it was published
// from is gone gets a deck of their own again; anyone else as before
const marketplace = vi.hoisted(() => ({
	findDeckBySlug: vi.fn(), getDeckForSale: vi.fn(), getOwnership: vi.fn(),
	restoreAuthorDeck: vi.fn(), createDeckInstance: vi.fn()
}));
vi.mock("$lib/server/marketplace.js", () => marketplace);
vi.mock("$lib/server/pool.js", () => ({ pool: { query: vi.fn() } }));
vi.mock("$lib/server/payments.js", () => ({ createCheckout: vi.fn() }));
vi.mock("$lib/server/mail.js", () => ({ sendMail: vi.fn(), supportEmail: "s@x" }));

const { actions } = await import("./+page.server.js");

const get = async userId => {
	try {
		return await actions.getDeck({ request: new Request("http://localhost/marketplace/alpha", { method: "POST" }), params: { slug: "alpha" }, locals: { userId }, url: new URL("http://localhost/marketplace/alpha") });
	} catch (thrown) {
		if (!thrown.status) throw thrown;
		return { status: thrown.status, location: thrown.location };
	}
};

describe("Get", () => {
	beforeEach(() => {
		for (const fn of Object.values(marketplace)) fn.mockReset();
		marketplace.findDeckBySlug.mockResolvedValue({ id: "m", slug: "alpha" });
		marketplace.getDeckForSale.mockResolvedValue({ id: "m", user_id: "author", for_sale: true, price_cents: 1000 });
	});

	it("the author, their deck gone: a deck of their own again, no buyer's copy", async () => {
		marketplace.getOwnership.mockResolvedValue({ owned: true, inLibrary: false });
		marketplace.restoreAuthorDeck.mockResolvedValue("d");
		expect(await get("author")).toEqual({ status: 303, location: "/my-flashcards" });
		expect(marketplace.restoreAuthorDeck).toHaveBeenCalledWith("author", "m");
		expect(marketplace.createDeckInstance).not.toHaveBeenCalled();
	});

	it("the author with their deck still there: they have it already", async () => {
		marketplace.getOwnership.mockResolvedValue({ owned: true, inLibrary: true });
		expect((await get("author")).data.errors).toEqual(["You already have this deck"]);
		expect(marketplace.restoreAuthorDeck).not.toHaveBeenCalled();
	});

	it("someone who bought it before: their copy back, as before", async () => {
		marketplace.getOwnership.mockResolvedValue({ owned: true, inLibrary: false });
		expect(await get("buyer")).toEqual({ status: 303, location: "/my-flashcards" });
		expect(marketplace.createDeckInstance).toHaveBeenCalledWith("buyer", "m");
		expect(marketplace.restoreAuthorDeck).not.toHaveBeenCalled();
	});

	it("a refusal is shown; a database error's own words are not", async () => {
		marketplace.getOwnership.mockResolvedValue({ owned: true, inLibrary: false });
		marketplace.createDeckInstance.mockRejectedValue(Object.assign(new Error("This deck was removed from Chesscards"), { refusal: true }));
		expect((await get("buyer")).data.errors).toEqual(["This deck was removed from Chesscards"]);
		marketplace.createDeckInstance.mockRejectedValue(new Error('relation "decks" does not exist'));
		await expect(get("buyer")).rejects.toThrow("relation");
	});
});
