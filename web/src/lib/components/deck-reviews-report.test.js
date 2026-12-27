import { it, expect, vi, afterEach } from "vitest"
import { mount, unmount, tick } from "svelte"

const page = vi.hoisted(() => ({ data: {} }));
vi.mock("$app/state", () => ({ page }));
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
const reports = target => [...target.querySelectorAll("button")].filter(button => button.textContent === "Report");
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
const answered = { deckAuthor: "Bo", authorResponse: "Thanks", authorResponseAt: "2026-12-02" };

afterEach(() => {
	for (const [component, target] of mounted) { unmount(component); target.remove(); }
	mounted = [];
	vi.unstubAllGlobals();
	page.data = {};
});

it("reports from a popup, which comes back with the text if it didn't go through", async () => {
	const fetch = answer({ type: "failure", data: { errors: ["Write your email, so we can answer you"] } }, { type: "success" });
	const host = openHost();
	const target = show({ reviews: [review("r1", answered)] });
	expect(target.querySelector(".response-label").textContent).toContain("Bo (author)");
	reports(target)[0].click();
	await tick();
	fill(host.querySelector("textarea"), "Spam");
	host.querySelector("button.default").click();
	await vi.waitFor(() => expect(host.textContent).toContain("Write your email"));
	expect(host.querySelector("textarea").value).toBe("Spam");
	fill(host.querySelector("input"), "me@x.test");
	host.querySelector("button.default").click();
	await vi.waitFor(() => expect(host.textContent).toContain("Thanks for letting us know"));
	expect([...host.querySelectorAll(".actions button")].map(button => button.textContent.trim())).toEqual(["OK"]);
	expect(document.activeElement).toBe(host.querySelector("button.default"));
	host.querySelector("button.default").click();
	await tick();
	expect(host.querySelector(".modal-content")).toBe(null);
	expect(target.textContent).toContain("Reported");
	const [url, { body }] = fetch.mock.calls[1];
	expect(url).toBe("/marketplace/alpha?/report");
	expect(Object.fromEntries(body)).toEqual({ reviewId: "r1", what: "review", problem: "Spam", email: "me@x.test" });
	expect(reports(target)).toHaveLength(1);
	expect(target.querySelector("#review-r1")).not.toBe(null);
});

it("asks no email of someone logged in, and sends nothing on Cancel", async () => {
	page.data = { user: { email: "me@x.test" } };
	const fetch = answer();
	const host = openHost();
	const target = show({ reviews: [review("r1")] });
	reports(target)[0].click();
	await tick();
	expect(host.querySelector("textarea")).not.toBe(null);
	expect(host.querySelector("input")).toBe(null);
	[...host.querySelectorAll("button")].find(button => button.textContent === "Cancel").click();
	await tick();
	expect(fetch).not.toHaveBeenCalled();
});

it("offers no report of what you wrote yourself, and none to an admin", () => {
	const count = props => reports(show(props)).length;
	expect(count({ reviews: [review("r1", { mine: true, ...answered })], canReview: true })).toBe(1);
	expect(count({ reviews: [review("r1", answered)], isAuthor: true })).toBe(1);
	expect(count({ reviews: [review("r1", answered)], isAdmin: true })).toBe(0);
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
