import { describe, it, expect, vi } from "vitest"
import { mount, unmount, flushSync } from "svelte"

// The Marketplace section of a deck of the user's own: the way to ask for its
// upload, shut once it is on the marketplace or waiting to be
vi.mock("$app/forms", () => ({ enhance: () => ({ destroy() {} }) }));
vi.mock("$app/state", () => ({ page: { data: { pageTitle: "Settings" } } }));
vi.mock("$lib/modals.svelte.js", () => ({ typedConfirmModal: async () => false }));
vi.mock("$lib/server/pool.js", () => ({ pool: { query: vi.fn(), connect: vi.fn() } }));

const { default: Settings } = await import("./+page.svelte");

const open = ({ listing = null, uploadRequest = null, holdsTaken = false }) => {
	const target = document.createElement("div");
	document.body.append(target);
	const data = {
		deck: {
			id: "d", name: "Deck", inOrder: true, reviewsInOrder: false, puzzleLadder: [14, 60, 180],
			retention: 0.9, isMarketplace: false, instanceId: null, ancestors: [], decks: [{ id: "d" }]
		},
		listing, uploadRequest, holdsTaken
	};
	const app = mount(Settings, { target, props: { data, form: null } });
	flushSync();
	const section = [...target.querySelectorAll("section")].find(s => s.querySelector("h3")?.textContent === "Marketplace");
	return {
		text: () => section.textContent.replace(/\s+/g, " "),
		button: () => section.querySelector("button"),
		links: () => [...section.querySelectorAll("a")].map(a => [a.textContent.trim(), a.getAttribute("href")]),
		close: () => { unmount(app); target.remove() }
	};
};

describe("a deck's Marketplace section", () => {
	it("asks for its upload, also after one was rejected", () => {
		for (const uploadRequest of [null, { status: "rejected", rejectionReason: "blurry" }]) {
			const view = open({ uploadRequest });
			expect(view.links()).toEqual([["Request upload to marketplace", "/my-flashcards/d/request-upload"]]);
			view.close();
		}
	});

	it("only has the button, disabled, once it is on the marketplace or waiting to be", () => {
		const listing = { id: "m", name: "Alpha", onSale: true, takenDownReason: null };
		for (const state of [{ listing }, { uploadRequest: { status: "pending" } }, { uploadRequest: { status: "approved" } }, { listing, holdsTaken: true }]) {
			const view = open(state);
			expect(view.button().textContent).toBe("Request upload to marketplace");
			expect(view.button().disabled).toBe(true);
			expect(view.links()).toEqual([]);
			view.close();
		}
	});
});
