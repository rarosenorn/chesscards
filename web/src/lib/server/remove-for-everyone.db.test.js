// @vitest-environment node
// An admin's removal of a marketplace deck for everyone, against a real
// database: a scratch one built from sql/init.sql for this file and dropped
// after it. Stripe and email are stand-ins. Skipped when Postgres can't be
// reached.
import "dotenv/config"
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest"
import { readFileSync } from "node:fs"
import pg from "pg"
import { migrate } from "../../../scripts/migrate.js"

const stripe = vi.hoisted(() => ({ refunds: [], failFor: new Set(), refundedFor: new Set(), session: null }));
vi.mock("stripe", () => ({
	default: class {
		checkout = { sessions: { retrieve: async () => stripe.session } };
		refunds = {
			create: async (params, options) => {
				if (stripe.failFor.has(params.payment_intent)) throw new Error("charge disputed");
				if (stripe.refundedFor.has(params.payment_intent)) throw Object.assign(new Error("already refunded"), { code: "charge_already_refunded" });
				stripe.refunds.push({ ...params, options });
				return { id: `re_${stripe.refunds.length}` };
			}
		}
	}
}));
const mail = vi.hoisted(() => ({ sent: [] }));
vi.mock("./mail.js", () => ({ sendMail: async message => { mail.sent.push(message) }, supportEmail: () => "support@x" }));

const NAME = `cc_test_remove_for_everyone_${process.pid}`;
const server = new pg.Client({ database: "postgres" });
const reachable = await server.connect().then(() => true, () => false);

const AUTHOR = "00000000-0000-4000-8000-00000000000a";
const PAID = "00000000-0000-4000-8000-00000000000b";
const LEFT = "00000000-0000-4000-8000-00000000000c";
const DISPUTED = "00000000-0000-4000-8000-00000000000d";
const FREE = "00000000-0000-4000-8000-00000000000e";
const LATE = "00000000-0000-4000-8000-00000000000f";
const MP = "00000000-0000-4000-8000-0000000000a1";
const OWN = "00000000-0000-4000-8000-0000000000c1";

let payments, m, pool;

describe.skipIf(!reachable)("removing a marketplace deck for everyone", () => {
	beforeAll(async () => {
		await server.query(`drop database if exists ${NAME}`);
		await server.query(`create database ${NAME}`);
		const setup = new pg.Client({ database: NAME });
		await setup.connect();
		await setup.query(readFileSync(new URL("../../../../sql/init.sql", import.meta.url), "utf8"));
		await migrate(setup);
		await setup.end();
		process.env.PGDATABASE = NAME;
		payments = await import("./payments.js");
		m = await import("./marketplace.js");
		({ pool } = await import("./pool.js"));
	});

	afterAll(async () => {
		await pool?.end();
		await server.query(`drop database if exists ${NAME}`);
		await server.end();
	});

	beforeEach(async () => {
		stripe.refunds = [];
		stripe.failFor = new Set();
		stripe.refundedFor = new Set();
		mail.sent = [];
		await pool.query(`truncate "user", marketplace_decks, decks, purchases cascade`);
		await pool.query(`
			insert into "user"(id, name, email, "emailVerified") values
				($1, 'Author', 'author@x', true), ($2, 'Paid', 'paid@x', true), ($3, 'Left', 'left@x', true),
				($4, 'Disputed', 'disputed@x', true), ($5, 'Free', 'free@x', true)`,
			[AUTHOR, PAID, LEFT, DISPUTED, FREE]);
		await pool.query(`
			insert into marketplace_decks(id, user_id, deck_id, name, slug, description, price, theme, image, image_type)
			values ($1, $2, null, 'Copied Deck', 'copied-deck', '[]', 20, 'openings', '\\x01', 'image/png')`, [MP, AUTHOR]);
		await pool.query(`insert into decks(id, user_id, name, position) values ($1, $2, 'Copied Deck', 1)`, [OWN, AUTHOR]);
		await pool.query(`update marketplace_decks set deck_id = $2 where id = $1`, [MP, OWN]);
		// paid and has it; paid and deleted it from their library; paid, but the
		// refund fails; got it while it was free; and a buyer whose account is gone
		await pool.query(`
			insert into purchases(user_id, marketplace_deck_id, price_cents, stripe_payment_intent_id, created_at) values
				($2, $1, 2000, 'pi_paid', now() - interval '4 days'), ($3, $1, 2000, 'pi_left', now() - interval '3 days'),
				($4, $1, 2000, 'pi_disputed', now() - interval '2 days'), ($5, $1, 0, null, now() - interval '1 day'),
				(null, $1, 2000, 'pi_gone', now())`,
			[MP, PAID, LEFT, DISPUTED, FREE]);
		await pool.query(`
			insert into marketplace_deck_instances(user_id, marketplace_deck_id, position) values
				($2, $1, 1), ($3, $1, 1), ($4, $1, 1)`, [MP, PAID, DISPUTED, FREE]);
		await pool.query(`
			insert into marketplace_reviews(marketplace_deck_id, user_id, recommended, body) values
				($1, $2, true, 'Good'), ($1, $3, false, 'Bad')`, [MP, PAID, FREE]);
	});

	const refundedOf = async intent =>
		(await pool.query("select refunded_at from purchases where stripe_payment_intent_id = $1", [intent])).rows[0].refunded_at;

	it("refunds every payment, takes it from every library and its reviews, and keeps the author's own deck", async () => {
		const removal = await payments.removeForEveryone(MP, "Copied from a book");
		expect(removal).toMatchObject({ first: true, name: "Copied Deck", reason: "Copied from a book", authorEmail: "author@x", refunded: 4, failed: 0 });
		expect(stripe.refunds.map(refund => refund.payment_intent).sort()).toEqual(["pi_disputed", "pi_gone", "pi_left", "pi_paid"]);
		for (const intent of ["pi_paid", "pi_left", "pi_disputed", "pi_gone"]) expect(await refundedOf(intent)).not.toBeNull();
		expect((await pool.query("select count(*)::int n from marketplace_deck_instances")).rows[0].n).toBe(0);
		expect((await pool.query("select count(*)::int n from marketplace_reviews")).rows[0].n).toBe(0);
		expect((await pool.query("select id from decks where user_id = $1", [AUTHOR])).rows).toEqual([{ id: OWN }]);
	});

	it("no one has it after, not even who got it free, but the author", async () => {
		await payments.removeForEveryone(MP, "Copied from a book");
		for (const user of [PAID, FREE]) expect(await m.getOwnership(user, MP)).toEqual({ owned: false, inLibrary: false });
		expect((await m.getOwnership(AUTHOR, MP)).owned).toBe(true);
		expect(await m.getDeckForSale(MP)).toMatchObject({ for_sale: false, removed: true });
	});

	it("tells everyone who had it why, and what they get back", async () => {
		await payments.removeForEveryone(MP, "Copied from a book");
		const byAddress = Object.fromEntries(mail.sent.map(message => [message.to, message]));
		expect(Object.keys(byAddress).sort()).toEqual(["disputed@x", "free@x", "left@x", "paid@x"]);
		expect(byAddress["paid@x"].subject).toBe("Removed from Chesscards: Copied Deck");
		expect(byAddress["paid@x"].text).toBe([
			`We have removed "Copied Deck" from Chesscards: Copied from a book`,
			"It is no longer in your flashcards, and we have refunded the $20.00 you paid for it.",
			"Questions? Reply to this email."
		].join("\n\n"));
		expect(byAddress["free@x"].text).toContain("\n\nIt is no longer in your flashcards.\n\n");
	});

	it("a refund that fails is said to come, stays to do, and goes through when tried again, telling no one twice", async () => {
		stripe.failFor.add("pi_disputed");
		const removal = await payments.removeForEveryone(MP, "Copied from a book");
		expect(removal).toMatchObject({ refunded: 3, failed: 1 });
		expect(mail.sent.find(message => message.to === "disputed@x").text).toContain("It is no longer in your flashcards. We will refund the $20.00 you paid for it.");
		expect(await refundedOf("pi_disputed")).toBeNull();
		expect((await pool.query("select count(*)::int n from marketplace_deck_instances")).rows[0].n).toBe(0);
		expect(await m.getUnrefunded(MP)).toEqual([expect.objectContaining({ email: "disputed@x", priceCents: 2000 })]);
		// its still-unrefunded payment doesn't make it theirs
		expect(await m.getOwnership(DISPUTED, MP)).toEqual({ owned: false, inLibrary: false });

		stripe.failFor.clear();
		mail.sent = [];
		const again = await payments.removeForEveryone(MP, "");
		expect(again).toMatchObject({ first: false, reason: "Copied from a book", refunded: 1, failed: 0 });
		expect(await refundedOf("pi_disputed")).not.toBeNull();
		expect(await m.getUnrefunded(MP)).toEqual([]);
		expect(mail.sent).toEqual([]);
	});

	it("a payment refunded already, by hand in Stripe, counts as refunded", async () => {
		stripe.refundedFor.add("pi_left");
		expect(await payments.removeForEveryone(MP, "Copied from a book")).toMatchObject({ refunded: 4, failed: 0 });
		expect(await refundedOf("pi_left")).not.toBeNull();
		expect(mail.sent.find(message => message.to === "left@x").text).toContain("we have refunded the $20.00");
	});

	it("refunds a buyer whose account is gone when the author's is gone too", async () => {
		await pool.query("update marketplace_decks set user_id = null, former_author_id = $1", [AUTHOR]);
		expect(await payments.removeForEveryone(MP, "Copied from a book")).toMatchObject({ refunded: 4, failed: 0 });
		expect(await refundedOf("pi_gone")).not.toBeNull();
	});

	it("lists a failed refund of a buyer whose account is gone when the author's is gone too", async () => {
		await pool.query("update marketplace_decks set user_id = null, former_author_id = $1", [AUTHOR]);
		stripe.failFor.add("pi_gone");
		await payments.removeForEveryone(MP, "Copied from a book");
		expect(await m.getUnrefunded(MP)).toEqual([expect.objectContaining({ email: null, priceCents: 2000 })]);
	});

	it("a Get after the removal is refused", async () => {
		await payments.removeForEveryone(MP, "Copied from a book");
		await expect(m.createDeckInstance(LEFT, MP)).rejects.toThrow("This deck was removed from Chesscards");
		expect((await pool.query("select count(*)::int n from marketplace_deck_instances")).rows[0].n).toBe(0);
	});

	it("a checkout paid after the removal is refunded and not given, and its buyer told why", async () => {
		await payments.removeForEveryone(MP, "Copied from a book");
		await pool.query("insert into \"user\"(id, name, email, \"emailVerified\") values ($1, 'Late', 'late@x', true)", [LATE]);
		mail.sent = [];
		stripe.session = {
			id: "cs_late", status: "complete", payment_status: "paid", amount_total: 2000, currency: "usd", created: 1,
			metadata: { userId: LATE, marketplaceDeckId: MP }, total_details: { amount_tax: 0, breakdown: { taxes: [] } },
			customer_details: { address: { country: "US" } },
			payment_intent: { id: "pi_late", latest_charge: { refunded: false, balance_transaction: { fee: 88, amount: 2000, currency: "usd" } } }
		};
		expect(await payments.fulfillCheckout("cs_late")).toBe("removed");
		expect(stripe.refunds.map(refund => refund.payment_intent)).toContain("pi_late");
		expect(await refundedOf("pi_late")).not.toBeNull();
		expect((await pool.query("select count(*)::int n from marketplace_deck_instances where user_id = $1", [LATE])).rows[0].n).toBe(0);
		expect(mail.sent.map(message => [message.to, message.text])).toEqual([["late@x", [
			`We have removed "Copied Deck" from Chesscards: Copied from a book`, "We have refunded the $20.00 you paid for it.", "Questions? Reply to this email."
		].join("\n\n")]]);
		// the same checkout again (Stripe's notification after the return page) does nothing more
		expect(await payments.fulfillCheckout("cs_late")).toBe("recorded");
		expect(stripe.refunds.filter(refund => refund.payment_intent === "pi_late")).toHaveLength(1);
	});

	it("a checkout paid after the removal whose refund fails: its buyer told the refund will come, and listed to try again", async () => {
		await payments.removeForEveryone(MP, "Copied from a book");
		await pool.query("insert into \"user\"(id, name, email, \"emailVerified\") values ($1, 'Late', 'late@x', true)", [LATE]);
		stripe.failFor.add("pi_late");
		stripe.session = {
			id: "cs_late", status: "complete", payment_status: "paid", amount_total: 2000, currency: "usd", created: 1,
			metadata: { userId: LATE, marketplaceDeckId: MP }, total_details: { amount_tax: 0, breakdown: { taxes: [] } },
			payment_intent: { id: "pi_late", latest_charge: { refunded: false } }
		};
		mail.sent = [];
		expect(await payments.fulfillCheckout("cs_late")).toBe("removed");
		expect(mail.sent.map(message => message.to)).toEqual(["late@x"]);
		expect(mail.sent[0].text).toContain("\n\nWe will refund the $20.00 you paid for it.\n\n");
		expect(await m.getUnrefunded(MP)).toEqual([expect.objectContaining({ email: "late@x" })]);
		stripe.failFor.clear();
		expect(await payments.removeForEveryone(MP, "")).toMatchObject({ first: false, refunded: 1 });
		expect(await refundedOf("pi_late")).not.toBeNull();
	});

	it("can't be restored or taken down again once removed", async () => {
		await payments.removeForEveryone(MP, "Copied from a book");
		expect(await m.setTakenDown(MP, null)).toBeUndefined();
		expect(await m.setTakenDown(MP, "Other")).toBeUndefined();
		expect((await pool.query("select taken_down_reason from marketplace_decks")).rows[0].taken_down_reason).toBe("Copied from a book");
	});

	it("leaves out the marketplace, but not for the author", async () => {
		await payments.removeForEveryone(MP, "Copied from a book");
		const listed = async user => (await pool.query(`
			select md.id from marketplace_decks md
			where ${m.FOR_SALE} or md.user_id = $1::uuid or ${m.OWNS("$1::uuid", "md.id")}`, [user])).rows;
		expect(await listed(FREE)).toEqual([]);
		expect(await listed(AUTHOR)).toEqual([{ id: MP }]);
	});

	it("removing a review or a response gives who wrote it and what it said, once", async () => {
		await pool.query("delete from marketplace_reviews");
		const { rows: [{ id }] } = await pool.query(`
			insert into marketplace_reviews(marketplace_deck_id, user_id, recommended, body, author_response, author_response_at)
			values ($1, $2, true, 'Good', 'Thanks', now()) returning id`, [MP, FREE]);
		expect(await m.getReviews(MP, null)).toMatchObject([{ author: "Free", authorResponse: "Thanks", deckAuthor: "Author" }]);
		expect(await m.getReportedReview(MP, id)).toEqual({ body: "Good", authorResponse: "Thanks", author: "Free", deckName: "Copied Deck" });
		expect(await m.removeReviewResponse(MP, id)).toEqual({ email: "author@x", text: "Thanks", deckName: "Copied Deck" });
		expect(await m.removeReviewResponse(MP, id)).toBe(undefined);
		expect(await m.removeReview(MP, id)).toEqual({ email: "free@x", text: "Good", deckName: "Copied Deck" });
		expect(await m.removeReview(MP, id)).toBe(undefined);
	});
});
