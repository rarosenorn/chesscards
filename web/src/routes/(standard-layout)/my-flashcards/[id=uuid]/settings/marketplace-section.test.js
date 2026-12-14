import { describe, it, expect, vi } from "vitest"
import { mount, unmount, flushSync } from "svelte"

// The Marketplace section of a deck of the user's own that is on the
// marketplace: its listing, the changes to its page asked for, and the way
// to ask for more
vi.mock("$app/forms", () => ({ enhance: () => ({ destroy() {} }) }));
vi.mock("$app/state", () => ({ page: { data: { pageTitle: "Settings" } } }));
vi.mock("$lib/modals.svelte.js", () => ({ typedConfirmModal: async () => false }));
vi.mock("$lib/server/pool.js", () => ({ pool: { query: vi.fn(), connect: vi.fn() } }));

const { default: Settings } = await import("./+page.svelte");

const open = listing => {
	const target = document.createElement("div");
	document.body.append(target);
	const data = {
		deck: {
			id: "d", name: "Deck", inOrder: true, reviewsInOrder: false, tacticLadder: null, parentLadder: [14, 60, 180],
			retention: null, parentRetention: 0.9, isMarketplace: false, instanceId: null, ancestors: [], decks: [{ id: "d", ladder: [14, 60, 180] }]
		},
		listing, uploadRequest: { status: "approved", name: "Alpha" }, holdsTaken: false
	};
	const app = mount(Settings, { target, props: { data, form: null } });
	flushSync();
	const section = [...target.querySelectorAll("section")].find(s => s.querySelector("h3")?.textContent === "Marketplace");
	return {
		text: () => section.textContent.replace(/\s+/g, " "),
		links: () => [...section.querySelectorAll("a")].map(a => [a.textContent.trim(), a.getAttribute("href")]),
		close: () => { unmount(app); target.remove() }
	};
};

const listing = changes => ({ id: "m", name: "Alpha", onSale: true, takenDownReason: null, changes });

describe("a deck on the marketplace, in its Settings", () => {
	it("Request changes, beside the Author dashboard", () => {
		const view = open(listing(null));
		expect(view.text()).toContain('This deck is on the marketplace as "Alpha".');
		expect(view.links()).toEqual([["Request changes", "/my-flashcards/d/request-changes"], ["Author dashboard", "/author"]]);
		view.close();
	});

	it("the changes asked for, waiting or rejected with the reason", () => {
		const waiting = open(listing({ status: "pending", parts: ["name", "description"] }));
		expect(waiting.text()).toContain("Changes to the name and description are waiting for review.");
		waiting.close();
		const rejected = open(listing({ status: "rejected", parts: ["thumbnail"], rejectionReason: "blurry" }));
		expect(rejected.text()).toContain('Changes to the thumbnail were rejected: "blurry"');
		rejected.close();
	});
});
