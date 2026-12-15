import { describe, it, expect, vi, beforeEach } from "vitest"

// An admin's Remove for everyone on a marketplace deck's page
const marketplace = vi.hoisted(() => ({ findDeckBySlug: vi.fn(), getDeckForSale: vi.fn(), setTakenDown: vi.fn() }));
vi.mock("$lib/server/marketplace.js", () => marketplace);
vi.mock("$lib/server/pool.js", () => ({ pool: { query: vi.fn() } }));
const payments = vi.hoisted(() => ({ removeForEveryone: vi.fn() }));
vi.mock("$lib/server/payments.js", () => payments);
const mail = vi.hoisted(() => ({ sendMail: vi.fn(async () => {}), supportEmail: () => "s@x" }));
vi.mock("$lib/server/mail.js", () => mail);

const { actions } = await import("./+page.server.js");

const post = async (action, { reason, isAdmin = true } = {}) => {
	const body = new FormData();
	if (reason !== undefined) body.set("reason", reason);
	try {
		return await actions[action]({ request: new Request("http://localhost/marketplace/alpha", { method: "POST", body }), params: { slug: "alpha" }, locals: { userId: "admin", isAdmin } });
	} catch (thrown) {
		return { status: thrown.status, location: thrown.location };
	}
};

describe("Remove for everyone", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		marketplace.findDeckBySlug.mockResolvedValue({ id: "m", slug: "alpha" });
		marketplace.getDeckForSale.mockResolvedValue({ id: "m", removed: false });
		payments.removeForEveryone.mockResolvedValue({ first: true, name: "Alpha", reason: "Copied", authorEmail: "author@x", refunded: 2, failed: 0 });
	});

	it("is the admin's alone", async () => {
		expect(await post("removeForEveryone", { reason: "Copied", isAdmin: false })).toEqual({ status: 404, location: undefined });
		expect(payments.removeForEveryone).not.toHaveBeenCalled();
	});

	it("needs a reason the first time", async () => {
		expect((await post("removeForEveryone", { reason: "  " })).data.errors).toEqual(["Write why the deck is removed; the author and everyone who has it are sent it"]);
		expect(payments.removeForEveryone).not.toHaveBeenCalled();
	});

	it("removes it, tells the author why and goes back to the deck's page", async () => {
		expect(await post("removeForEveryone", { reason: "Copied" })).toEqual({ status: 303, location: "/marketplace/alpha" });
		expect(payments.removeForEveryone).toHaveBeenCalledWith("m", "Copied");
		expect(mail.sendMail).toHaveBeenCalledOnce();
		expect(mail.sendMail.mock.calls[0][0]).toMatchObject({ to: "author@x", subject: "Your marketplace deck: Alpha" });
		expect(mail.sendMail.mock.calls[0][0].text).toBe(`We have removed "Alpha" from Chesscards for everyone who had it: Copied\n\nThose who bought it are refunded, and your share of those sales is taken back from your payouts. The deck in your own flashcards stays. If you think this is wrong, reply to this email.`);
	});

	it("a deck no one paid for: the author isn't told of refunds", async () => {
		payments.removeForEveryone.mockResolvedValue({ first: true, name: "Alpha", reason: "Copied", authorEmail: "author@x", refunded: 0, failed: 0 });
		await post("removeForEveryone", { reason: "Copied" });
		expect(mail.sendMail.mock.calls[0][0].text).toBe(`We have removed "Alpha" from Chesscards for everyone who had it: Copied\n\nThe deck in your own flashcards stays. If you think this is wrong, reply to this email.`);
	});

	it("posted again for a removed deck, tries the refunds again without a reason and tells the author nothing", async () => {
		marketplace.getDeckForSale.mockResolvedValue({ id: "m", removed: true });
		payments.removeForEveryone.mockResolvedValue({ first: false, name: "Alpha", reason: "Copied", authorEmail: "author@x", refunded: 1, failed: 0 });
		expect(await post("removeForEveryone")).toEqual({ status: 303, location: "/marketplace/alpha" });
		expect(payments.removeForEveryone).toHaveBeenCalledWith("m", undefined);
		expect(mail.sendMail).not.toHaveBeenCalled();
	});

	it("a removed deck can't be restored or taken down", async () => {
		marketplace.setTakenDown.mockResolvedValue(undefined);
		expect((await post("restore")).data.errors).toEqual(["The deck was removed for everyone"]);
		expect((await post("takeDown", { reason: "Other" })).data.errors).toEqual(["The deck was removed for everyone"]);
		expect(mail.sendMail).not.toHaveBeenCalled();
	});
});
