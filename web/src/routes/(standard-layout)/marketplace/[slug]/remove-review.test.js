import { it, expect, vi, beforeEach } from "vitest"

// An admin's removal of a review, or of the author's response to one
const marketplace = vi.hoisted(() => ({ findDeckBySlug: vi.fn(), removeReview: vi.fn(), removeReviewResponse: vi.fn() }));
vi.mock("$lib/server/marketplace.js", () => marketplace);
vi.mock("$lib/server/pool.js", () => ({ pool: { query: vi.fn() } }));
vi.mock("$lib/server/payments.js", () => ({}));
const mail = vi.hoisted(() => ({ sendMail: vi.fn(async () => {}), supportEmail: () => "s@x" }));
vi.mock("$lib/server/mail.js", () => mail);
const { actions } = await import("./+page.server.js");

const REVIEW = "00000000-0000-4000-8000-0000000000e1";
const post = (action, fields, isAdmin = true) => {
	const body = new FormData();
	for (const [key, value] of Object.entries({ reviewId: REVIEW, ...fields })) body.set(key, value);
	return actions[action]({ request: new Request("http://localhost/", { method: "POST", body }), params: { slug: "alpha" }, locals: { userId: "admin", isAdmin } });
}

beforeEach(() => {
	vi.clearAllMocks();
	marketplace.findDeckBySlug.mockResolvedValue({ id: "m", slug: "alpha" });
});

it.each([["removeReview", "removeReview", "review of"], ["removeResponse", "removeReviewResponse", "response to a review of"]])("%s needs an admin and a reason, and emails the writer", async (action, remove, what) => {
	marketplace[remove].mockResolvedValue({ email: "writer@x", text: "Buy my <b>", deckName: "Alpha" });
	expect((await post(action, { reason: "Spam" }, false)).status).toBe(403);
	expect((await post(action, { reason: " " })).status).toBe(400);
	expect(marketplace[remove]).not.toHaveBeenCalled();

	expect(await post(action, { reason: "Spam" })).toBe(undefined);
	expect(marketplace[remove]).toHaveBeenCalledWith("m", REVIEW);
	const sent = mail.sendMail.mock.calls[0][0];
	expect(sent).toMatchObject({ to: "writer@x", replyTo: "s@x", subject: `Your ${what} "Alpha"` });
	expect(sent.text).toBe(`We have removed your ${what} "Alpha" from Chesscards: Spam\n\nIt said: Buy my <b>\n\nIf you think this is wrong, reply to this email.`);
	expect(sent.html).toContain("Buy my &lt;b>");

	mail.sendMail.mockClear();
	marketplace[remove].mockResolvedValue(undefined);
	expect((await post(action, { reason: "Spam" })).status).toBe(404);
	expect(mail.sendMail).not.toHaveBeenCalled();
});
