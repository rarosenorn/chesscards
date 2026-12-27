import { it, expect, vi, afterEach } from "vitest"
import { mount, unmount, tick } from "svelte"

vi.mock("$app/navigation", () => ({ goto: vi.fn(), invalidateAll: vi.fn() }));
vi.mock("$app/forms", () => ({ deserialize: JSON.parse }));
const { default: DeckReviews } = await import("./DeckReviews.svelte");
const { default: ModalHost } = await import("./ModalHost.svelte");

const review = (id, more) => ({ id, recommended: true, body: "Good", author: "Ann", mine: false, helpful: 0, unhelpful: 0, myVote: 0, cardsStudied: 1, createdAt: "2026-12-01", editableMs: 0, ...more });
let mounted = [];
const show = props => {
	const target = document.createElement("div");
	document.body.append(target);
	mounted.push([mount(DeckReviews, { target, props: { slug: "alpha", ...props } }), target]);
	return target;
}
const openHost = () => {
	HTMLDialogElement.prototype.showModal ??= function () { this.open = true };
	HTMLDialogElement.prototype.close ??= function () { this.open = false; this.dispatchEvent(new Event("close")) };
	const host = document.createElement("div");
	document.body.append(host);
	mounted.push([mount(ModalHost, { target: host }), host]);
	return host;
}
const fill = (field, value) => {
	field.value = value;
	field.dispatchEvent(new Event("input", { bubbles: true }));
}
const answer = (...results) => {
	const fetch = vi.fn(async () => ({ text: async () => JSON.stringify(results.shift()) }));
	vi.stubGlobal("fetch", fetch);
	return fetch;
}
afterEach(() => {
	for (const [component, target] of mounted) { unmount(component); target.remove(); }
	mounted = [];
	vi.unstubAllGlobals();
});

it("shows the author's name on their response", () => {
	const target = show({ reviews: [review("r1", { deckAuthor: "Bo", authorResponse: "Thanks", authorResponseAt: "2026-12-02" })] });
	expect(target.querySelector(".response-label").textContent).toMatch(/^Bo Dec 2/);
});

it("sends the admin's reason with a removal", async () => {
	const fetch = answer({ type: "success" });
	const host = openHost();
	const target = show({ reviews: [review("r1")], isAdmin: true });
	[...target.querySelectorAll("button")].find(button => button.textContent === "Remove").click();
	await tick();
	fill(host.querySelector("input"), "Spam");
	await tick();
	host.querySelector("button.default").click();
	await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
	const [url, { body }] = fetch.mock.calls[0];
	expect(url).toBe("/marketplace/alpha?/removeReview");
	expect(Object.fromEntries(body)).toEqual({ reviewId: "r1", reason: "Spam" });
});
