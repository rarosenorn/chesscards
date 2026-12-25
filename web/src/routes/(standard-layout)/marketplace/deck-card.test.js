// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest"
import { mount, unmount, flushSync } from "svelte"

vi.mock("$app/state", () => ({
	page: { url: new URL("http://localhost/marketplace"), data: { pageTitle: "Marketplace" } },
	navigating: { to: null }
}));

const { default: Marketplace } = await import("./+page@.svelte");

describe("the marketplace's deck cards", () => {
	it("say one card or how many, and the price or that the deck is owned", () => {
		const deck = { name: "Deck", author: "Someone", price: 0, reviewCount: 0, recommendCount: 0, owned: false };
		const target = document.body.appendChild(document.createElement("div"));
		const app = mount(Marketplace, { target, props: { data: { themes: ["tactics"], mpDecks: [
			{ ...deck, id: "a", slug: "a", cardCount: "1" },
			{ ...deck, id: "b", slug: "b", cardCount: "12", owned: true }
		] } } });
		flushSync();
		const meta = [...target.querySelectorAll(".deck-meta")].map(el => el.textContent.replace(/\s+/g, " ").trim());
		expect(meta).toEqual(["1 card Free", "12 cards Owned"]);
		unmount(app);
		target.remove();
	})
})
