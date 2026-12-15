import "dotenv/config"
import Stripe from "stripe"
import { pool } from "./pool.js"
import * as marketplace from "./marketplace.js"
import { removeTaken } from "./decks.js"
import { sendMail, supportEmail } from "./mail.js"
import { formatCents, AUTHOR_SHARE } from "../money.js"

const TERMS_VERSION = "2026-12-15";
const AUTHOR_TERMS_VERSION = "2026-12-15";
// on-demand online course, written material
const TAX_CODE = "txcd_20060358";

let client;
const stripe = () => client ??= new Stripe(process.env.STRIPE_SECRET_KEY);

const siteUrl = () => process.env.BETTER_AUTH_URL ?? "http://localhost:5173";

const createCheckout = async ({ user, deck }) => {
	const session = await stripe().checkout.sessions.create({
		mode: "payment",
		line_items: [{
			quantity: 1,
			price_data: {
				currency: "usd",
				unit_amount: deck.price_cents,
				tax_behavior: "inclusive",
				product_data: { name: deck.name, tax_code: TAX_CODE, metadata: { marketplaceDeckId: deck.id } }
			}
		}],
		automatic_tax: { enabled: true },
		customer_email: user.email,
		client_reference_id: user.id,
		metadata: {
			userId: user.id,
			marketplaceDeckId: deck.id,
			termsVersion: TERMS_VERSION
		},
		payment_intent_data: { metadata: { userId: user.id, marketplaceDeckId: deck.id } },
		success_url: `${siteUrl()}/marketplace/checkout-complete?session_id={CHECKOUT_SESSION_ID}`,
		cancel_url: `${siteUrl()}/marketplace/${encodeURIComponent(deck.slug)}`,
		integration_identifier: "deck_purchase_kqwmzrtb"
	});
	return session.url;
}

// The fee is in the balance's currency; the price and tax in the deck's
// (USD), whatever the buyer paid in.
const feeInSaleCurrency = ({ priceCents, currency }, balance) => balance.currency === currency
	? balance.fee
	: Math.round(balance.fee * priceCents / balance.amount);

const authorShare = ({ priceCents, taxCents, feeCents }) =>
	Math.max(0, Math.floor((priceCents - taxCents - feeCents) * AUTHOR_SHARE));

// Stripe attaches the fee to a payment a moment after it succeeds: the
// purchase gets it, and with it the author's share, when it is there.
const recordFee = async (paymentIntentId, balance) => {
	const { rows: [purchase] } = await pool.query(
		`select price_cents "priceCents", tax_cents "taxCents", currency from purchases
		where stripe_payment_intent_id = $1 and fee_cents is null`, [paymentIntentId]);
	if (!purchase) return false;
	const feeCents = feeInSaleCurrency(purchase, balance);
	await pool.query(
		`update purchases set fee_cents = $2, author_share_cents = $3
		where stripe_payment_intent_id = $1 and fee_cents is null`,
		[paymentIntentId, feeCents, authorShare({ ...purchase, feeCents })]);
	return true;
}

const sendConfirmation = async ({ userId, deckName, priceCents, date }) => {
	const { rows: [user] } = await pool.query('select email from "user" where id = $1', [userId]);
	if (!user) return;
	const support = supportEmail();
	const lines = [
		`Thanks for buying ${deckName} for ${formatCents(priceCents)} (VAT included). It's in My flashcards: ${siteUrl()}/my-flashcards`,
		`30-day money-back guarantee: email ${support} by ${new Date(date.getTime() + 30 * 864e5).toDateString()} and we'll refund you in full. It covers your 14-day right of withdrawal under EU law.`,
		`Terms of sale: ${siteUrl()}/terms`
	];
	await sendMail({
		to: user.email,
		replyTo: support,
		subject: `Your Chesscards purchase: ${deckName}`,
		text: lines.join("\n\n"),
		html: lines.map(line => `<p>${line.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>`).join("")
	});
}

// Called by Stripe's notification and by the page Stripe sends the buyer
// back to, whichever comes first; the second does nothing.
const fulfillCheckout = async (sessionId, expectedUserId) => {
	const session = await stripe().checkout.sessions.retrieve(sessionId, {
		expand: ["payment_intent.latest_charge.balance_transaction", "total_details.breakdown"]
	});
	if (session.status !== "complete" || session.payment_status === "unpaid") return "unpaid";
	const { userId, marketplaceDeckId, termsVersion } = session.metadata ?? {};
	if (!userId || !marketplaceDeckId) return "not-a-deck";
	if (expectedUserId && userId !== expectedUserId) return "not-yours";
	// refunded before we heard of it, say while the server was down
	if (session.payment_intent?.latest_charge?.refunded) return "refunded";
	// the buyer deleted their account before the payment came through
	const { rowCount: buyerExists } = await pool.query('select 1 from "user" where id = $1', [userId]);
	if (!buyerExists) {
		await stripe().refunds.create({ payment_intent: session.payment_intent.id }, { idempotencyKey: `no-buyer-${session.id}` });
		return "no-buyer";
	}
	const balance = session.payment_intent?.latest_charge?.balance_transaction;

	const priceCents = session.amount_total;
	const taxCents = session.total_details?.amount_tax ?? 0;
	const taxes = session.total_details?.breakdown?.taxes ?? [];
	// effective_percentage: with automatic tax, percentage also counts the
	// rates of places we don't collect in
	const taxRate = taxes.length > 0
		? taxes.reduce((sum, tax) => sum + (tax.amount > 0 ? Number(tax.rate?.effective_percentage ?? tax.rate?.percentage ?? 0) : 0), 0)
		: taxCents === 0 ? 0 : null;
	const feeCents = balance ? feeInSaleCurrency({ priceCents, currency: session.currency }, balance) : null;
	const result = await marketplace.recordPaidPurchase({
		userId, marketplaceDeckId, priceCents, taxCents, taxRate, feeCents,
		country: session.customer_details?.address?.country ?? null,
		currency: session.currency,
		authorShareCents: feeCents === null ? null : authorShare({ priceCents, taxCents, feeCents }),
		checkoutSessionId: session.id,
		paymentIntentId: session.payment_intent.id,
		termsVersion
	});
	if (result === "duplicate") {
		await stripe().refunds.create(
			{ payment_intent: session.payment_intent.id, metadata: { reason: "deck already owned" } },
			{ idempotencyKey: `duplicate-${session.id}` }
		);
	}
	if (result === "removed") {
		const refunded = await refundRemoved(session.payment_intent.id);
		const deck = await marketplace.getDeckForSale(marketplaceDeckId);
		const { rows: [buyer] } = await pool.query('select email from "user" where id = $1', [userId]);
		if (deck && buyer) {
			const line = `We ${refunded ? "have refunded" : "will refund"} the ${formatCents(priceCents)} you paid for it.`;
			await sendRemovalNotice(buyer.email, deck.name, deck.taken_down_reason, line)
				.catch(err => console.error("removal email failed", err));
		}
	}
	if (result === "new") {
		const deck = await marketplace.getDeckForSale(marketplaceDeckId);
		await sendConfirmation({ userId, deckName: deck?.name ?? "your deck", priceCents, date: new Date(session.created * 1000) })
			.catch(err => console.error("purchase confirmation email failed", err));
	}
	return result;
}

// a payment whose fee never reached us (its notification came before the
// purchase was recorded) gets it from Stripe; run before payouts
const fillMissingFees = async () => {
	const { rows } = await pool.query(`
		select stripe_payment_intent_id id from purchases
		where fee_cents is null and stripe_payment_intent_id is not null and refunded_at is null`);
	for (const { id } of rows) {
		const intent = await stripe().paymentIntents.retrieve(id, { expand: ["latest_charge.balance_transaction"] });
		const balance = intent.latest_charge?.balance_transaction;
		if (balance) await recordFee(id, balance);
	}
}

// A refund, or a chargeback lost: the purchase no longer counts, and the
// deck leaves the buyer's library unless they have bought it again since.
const refundPurchase = async paymentIntentId => {
	const { rows: [purchase] } = await pool.query(`
		update purchases set refunded_at = coalesce(refunded_at, now())
		where stripe_payment_intent_id = $1
		returning user_id, marketplace_deck_id`,
		[paymentIntentId]
	);
	if (!purchase?.user_id) return false;
	const { user_id: userId, marketplace_deck_id: deckId } = purchase;
	if ((await marketplace.getOwnership(userId, deckId)).owned) return true;
	await pool.query("delete from marketplace_reviews where user_id = $1 and marketplace_deck_id = $2", [userId, deckId]);
	const { rows: [instance] } = await pool.query(
		"select id from marketplace_deck_instances where user_id = $1 and marketplace_deck_id = $2", [userId, deckId]);
	if (instance) await removeTaken(userId, instance.id);
	return true;
}

// A payment for a deck removed for everyone, refunded. False when Stripe
// refuses: the deck's page lists it for an admin to try again. No idempotency
// key: Stripe keeps a key's failure for a day, which would fail the retry the
// same way, and it refuses a second full refund anyway; one refunded already
// (by hand in Stripe, say) counts as done.
const refundRemoved = async paymentIntentId => {
	try {
		if (!paymentIntentId) throw new Error("no Stripe payment");
		await stripe().refunds.create({ payment_intent: paymentIntentId, metadata: { reason: "deck removed" } })
			.catch(err => { if (err.code !== "charge_already_refunded") throw err; });
		await refundPurchase(paymentIntentId);
		return true;
	} catch (err) {
		console.error(`refund of payment ${paymentIntentId} for a removed deck failed:`, err.message);
		return false;
	}
}

const sendRemovalNotice = (to, deckName, reason, line) => {
	const lines = [`We have removed "${deckName}" from Chesscards: ${reason}`, line, "Questions? Reply to this email."];
	return sendMail({
		to,
		replyTo: supportEmail(),
		subject: `Removed from Chesscards: ${deckName}`,
		text: lines.join("\n\n"),
		html: lines.map(line => `<p>${line.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>`).join("")
	});
}

const refundLine = (purchase, refunded) => !purchase ? "It is no longer in your flashcards."
	: refunded ? `It is no longer in your flashcards, and we have refunded the ${formatCents(purchase.priceCents)} you paid for it.`
	: `It is no longer in your flashcards. We will refund the ${formatCents(purchase.priceCents)} you paid for it.`;

// An admin removes a deck for everyone, as one made of stolen work: no one
// can have it any more, every payment for it is refunded, and it leaves every
// library. Done again, it tries the refunds that failed once more; only the
// first time tells those who had it. Null for no such deck.
const removeForEveryone = async (marketplaceDeckId, reason) => {
	const removal = await marketplace.markRemoved(marketplaceDeckId, reason);
	if (!removal) return null;
	const { deck, owed, holders } = removal;
	const refunded = new Set();
	for (const purchase of owed) {
		if (await refundRemoved(purchase.paymentIntentId)) refunded.add(purchase.id);
	}
	for (const instance of await marketplace.getDeckInstances(deck.id)) await removeTaken(instance.userId, instance.id);
	if (deck.first) {
		for (const holder of holders.filter(holder => holder.email)) {
			const purchase = owed.find(owing => owing.userId === holder.id);
			await sendRemovalNotice(holder.email, deck.name, deck.reason, refundLine(purchase, purchase && refunded.has(purchase.id)))
				.catch(err => console.error("removal email failed", err));
		}
	}
	return { ...deck, refunded: refunded.size, failed: owed.length - refunded.size };
}

const constructEvent = (body, signature) =>
	stripe().webhooks.constructEvent(body, signature, process.env.STRIPE_WEBHOOK_SECRET);

const handleEvent = async event => {
	const object = event.data.object;
	switch (event.type) {
		case "checkout.session.completed":
		case "checkout.session.async_payment_succeeded":
			return fulfillCheckout(object.id);
		case "charge.updated":
			if (!object.balance_transaction || !event.data.previous_attributes || !("balance_transaction" in event.data.previous_attributes)) return null;
			return recordFee(object.payment_intent, await stripe().balanceTransactions.retrieve(object.balance_transaction));
		case "charge.refunded":
			return object.refunded ? refundPurchase(object.payment_intent) : null;
		case "charge.dispute.closed":
			return object.status === "lost" ? refundPurchase(object.payment_intent) : null;
		default:
			return null;
	}
}

export { TERMS_VERSION, AUTHOR_TERMS_VERSION, createCheckout, fillMissingFees, fulfillCheckout, refundPurchase, removeForEveryone, constructEvent, handleEvent, authorShare }
