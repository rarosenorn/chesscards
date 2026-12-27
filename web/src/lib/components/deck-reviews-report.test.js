import { it, expect, vi, afterEach } from "vitest"
import { mount, unmount, tick } from "svelte"

vi.mock("$app/state", () => ({ page: { url: new URL("https://site.test/marketplace/alpha") } }));
vi.mock("$app/navigation", () => ({ goto: vi.fn(), invalidateAll: vi.fn() }));
vi.mock("$app/forms", () => ({ deserialize: JSON.parse }));
const { default: DeckReviews } = await import("./DeckReviews.svelte");
const { default: ModalHost } = await import("./ModalHost.svelte");

const review = (id, more) => ({ id, recommended: true, body: "Good", author: "Ann", mine: false, helpful: 0, unhelpful: 0, myVote: 0, cardsStudied: 1, createdAt: "2026-12-01", editableMs: 0, ...more });
let mounted = [];
const show = props => {
	const target = document.createElement("div");
	document.body.append(target);
	mounted.push([mount(DeckReviews, { target, props: { slug: "alpha", supportEmail: "s@x.test", ...props } }), target]);
	return target;
}
const reports = target => [...target.querySelectorAll("a.link-btn")].map(a => new URL(a.href));

afterEach(() => {
	for (const [component, target] of mounted) { unmount(component); target.remove(); }
	mounted = [];
	vi.unstubAllGlobals();
});

it("reports a review and a response by an email that links to the review", () => {
	const target = show({ reviews: [review("r1", { authorResponse: "Thanks", authorResponseAt: "2026-12-02" })] });
	const links = reports(target);
	expect(links.map(link => link.searchParams.get("subject"))).toEqual(["Report a review", "Report a response"]);
	for (const link of links) {
		expect(link.pathname).toBe("s@x.test");
		expect(link.searchParams.get("body")).toContain("https://site.test/marketplace/alpha#review-r1");
	}
	expect(target.querySelector("#review-r1")).not.toBe(null);
});

it("offers no report of what you wrote yourself, and none to an admin", () => {
	const answered = { authorResponse: "Thanks", authorResponseAt: "2026-12-02" };
	const subjects = props => reports(show(props)).map(link => link.searchParams.get("subject"));
	expect(subjects({ reviews: [review("r1", { mine: true, ...answered })], canReview: true })).toEqual(["Report a response"]);
	expect(subjects({ reviews: [review("r1", answered)], isAuthor: true })).toEqual(["Report a review"]);
	expect(subjects({ reviews: [review("r1", answered)], isAdmin: true })).toEqual([]);
});

it("sends the admin's reason with a removal", async () => {
	HTMLDialogElement.prototype.showModal ??= function () { this.open = true };
	HTMLDialogElement.prototype.close ??= function () { this.open = false; this.dispatchEvent(new Event("close")) };
	const fetch = vi.fn(async () => ({ text: async () => JSON.stringify({ type: "success" }) }));
	vi.stubGlobal("fetch", fetch);
	const host = document.createElement("div");
	document.body.append(host);
	mounted.push([mount(ModalHost, { target: host }), host]);
	const target = show({ reviews: [review("r1")], isAdmin: true });
	[...target.querySelectorAll("button")].find(button => button.textContent === "Remove").click();
	await tick();
	const field = host.querySelector("input");
	field.value = "Spam";
	field.dispatchEvent(new Event("input", { bubbles: true }));
	await tick();
	host.querySelector("button.default").click();
	await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
	const [url, { body }] = fetch.mock.calls[0];
	expect(url).toBe("/marketplace/alpha?/removeReview");
	expect(Object.fromEntries(body)).toEqual({ reviewId: "r1", reason: "Spam" });
});
