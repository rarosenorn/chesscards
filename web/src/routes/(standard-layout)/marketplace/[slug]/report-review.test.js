import { it, expect, vi, beforeEach } from "vitest"

// Reporting a review, or the author's response to one
const marketplace = vi.hoisted(() => ({ findDeckBySlug: vi.fn(), getReportedReview: vi.fn() }));
vi.mock("$lib/server/marketplace.js", () => marketplace);
vi.mock("$lib/server/pool.js", () => ({ pool: { query: vi.fn() } }));
vi.mock("$lib/server/payments.js", () => ({}));
const mail = vi.hoisted(() => ({ sendMail: vi.fn(), supportEmail: () => "s@x" }));
vi.mock("$lib/server/mail.js", () => mail);
const { actions } = await import("./+page.server.js");

const REVIEW = "00000000-0000-4000-8000-0000000000e1";
let address = 0;
const post = (fields, locals = {}, from = `ip${++address}`) => {
	const body = new FormData();
	for (const [key, value] of Object.entries({ reviewId: REVIEW, what: "review", problem: "Spam", email: `${from}@site.test`, ...fields })) body.set(key, value);
	const request = new Request("http://localhost/", { method: "POST", body });
	return actions.report({ request, params: { slug: "alpha" }, locals, url: new URL("https://site.test/marketplace/alpha"), getClientAddress: () => from });
}

beforeEach(() => {
	mail.sendMail.mockReset().mockResolvedValue();
	marketplace.findDeckBySlug.mockResolvedValue({ id: "m", slug: "alpha" });
	marketplace.getReportedReview.mockReset().mockResolvedValue({ body: "Buy pills", authorResponse: null, author: "Ann", deckName: "Alpha" });
});

it("emails support, with a reply going to the reporter, and confirms without the reporter's words", async () => {
	expect(await post({ email: "me@site.test" })).toBe(undefined);
	const [report, receipt] = mail.sendMail.mock.calls.map(call => call[0]);
	expect(report).toMatchObject({ to: "s@x", replyTo: "me@site.test", subject: "Report: a review on Alpha" });
	for (const part of ["Ann's review", "Spam", "Buy pills", `https://site.test/marketplace/alpha#review-${REVIEW}`]) expect(report.text).toContain(part);
	expect(receipt).toMatchObject({ to: "me@site.test", replyTo: "s@x" });
	expect(receipt.text).not.toContain("Spam");
});

it("needs no reason", async () => {
	expect(await post({ problem: " " })).toBe(undefined);
	expect(mail.sendMail.mock.calls[0][0].text).toContain("No reason given.");
});

it("takes the account's email over one sent along", async () => {
	await post({ email: "other@site.test" }, { userId: "u", user: { email: "mine@site.test" } });
	expect(mail.sendMail.mock.calls.map(call => call[0].to)).toEqual(["s@x", "mine@site.test"]);
});

it("refuses a report with a bad email or about nothing there", async () => {
	expect((await post({ email: "" })).status).toBe(400);
	expect((await post({ email: "a@site.test, b@site.test" })).status).toBe(400);
	expect((await post({ what: "response" })).status).toBe(404);
	expect((await post({ reviewId: "x" })).status).toBe(404);
	expect(mail.sendMail).not.toHaveBeenCalled();
});

it("says so when the email to support fails", async () => {
	mail.sendMail.mockRejectedValue(new Error("down"));
	vi.spyOn(console, "error").mockImplementationOnce(() => {});
	expect((await post({})).status).toBe(500);
	expect(mail.sendMail).toHaveBeenCalledOnce();
});

it("stops the sixth report in an hour from one address", async () => {
	for (let i = 0; i < 5; i++) expect(await post({ email: `n${i}@site.test` }, {}, "same")).toBe(undefined);
	expect((await post({ email: "n6@site.test" }, {}, "same")).status).toBe(429);
});
