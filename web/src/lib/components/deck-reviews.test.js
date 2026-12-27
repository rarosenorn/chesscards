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

it("filters by verdict, with the one in use marked", async () => {
	const target = show({ reviews: [review("r1", { body: "Yes" }), review("r2", { recommended: false, body: "No" }), review("r3", { body: "Sure" })] });
	const buttons = [...target.querySelectorAll(".filter button")];
	const state = () => [
		buttons.find(button => button.getAttribute("aria-pressed") === "true").textContent,
		[...target.querySelectorAll(".review-body")].map(body => body.textContent).sort().join()
	];
	expect(buttons.map(button => button.textContent)).toEqual(["All (3)", "Recommended (2)", "Not recommended (1)"]);
	expect(state()).toEqual(["All (3)", "No,Sure,Yes"]);
	buttons[1].click();
	await tick();
	expect(state()).toEqual(["Recommended (2)", "Sure,Yes"]);
	buttons[2].click();
	await tick();
	expect(state()).toEqual(["Not recommended (1)", "No"]);
	buttons[0].click();
	await tick();
	expect(state()).toEqual(["All (3)", "No,Sure,Yes"]);
});

it("the author responds in a popup, which keeps the text when closed or refused", async () => {
	const fetch = answer({ type: "failure", data: { errors: ["No"] } }, { type: "success" });
	const host = openHost();
	const target = show({ reviews: [review("r1"), review("r2", { deckAuthor: "Bo", authorResponse: "Thanks", authorResponseAt: "2026-12-02" })], isAuthor: true });
	const press = async (root, label) => {
		[...root.querySelectorAll("button")].find(button => button.textContent.trim() === label).click();
		await tick();
	}
	await press(target, "Respond");
	expect(host.querySelector("h2").textContent).toBe("Respond to Ann");
	fill(host.querySelector("textarea"), "Glad you like it");
	await press(host, "Cancel");
	await press(target, "Respond");
	expect(host.querySelector("textarea").value).toBe("Glad you like it");
	await press(host, "Save");
	await vi.waitFor(() => expect(host.textContent).toContain("No"));
	expect(host.querySelector("textarea").value).toBe("Glad you like it");
	await press(host, "Save");
	await vi.waitFor(() => expect(host.querySelector("textarea")).toBe(null));
	expect(fetch.mock.calls[1][0]).toBe("/marketplace/alpha?/respond");
	expect(Object.fromEntries(fetch.mock.calls[1][1].body)).toEqual({ reviewId: "r1", response: "Glad you like it" });

	await press(target, "Edit");
	expect(host.querySelector("h2").textContent).toBe("Edit response");
	expect(host.querySelector("textarea").value).toBe("Thanks");
	await press(host, "Cancel");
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
