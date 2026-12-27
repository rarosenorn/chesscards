import { error, fail, redirect } from "@sveltejs/kit"
import { pool } from "$lib/server/pool.js"
import * as marketplace from "$lib/server/marketplace.js"
import * as payments from "$lib/server/payments.js"
import { sendMail, supportEmail } from "$lib/server/mail.js"
import { takeReport } from "$lib/server/report-limit.js"
import { z } from "zod"

export const load = async ({ params, locals, url }) => {
	const found = await marketplace.findDeckBySlug(params.slug);
	if (!found) error(404);
	const { rows } = await pool.query(`
		select md.id, md.slug, md.name, md.theme, md.description, md.price, coalesce(u.name, md.author_name) author, count(mc.id) "cardCount",
			md.on_sale "onSale", md.taken_down_reason "takenDownReason", md.removed_at is not null removed,
			${marketplace.FOR_SALE} "forSale",
			coalesce(md.user_id = $2::uuid, false) "isAuthor",
			${marketplace.REVIEW_COUNTS}
		from marketplace_decks md
		left join marketplace_cards mc on md.id = mc.marketplace_deck_id
		left join "user" u on u.id = md.user_id
		where md.id = $1
		group by md.id, u.name`,
		[found.id, locals.userId ?? null]
	);
	if (!rows[0]) error(404);
	const ownership = locals.userId
		? await marketplace.getOwnership(locals.userId, found.id)
		: { owned: false, inLibrary: false };
	const mpDeck = rows[0];
	if (!mpDeck.forSale && !ownership.owned && !locals.isAdmin) error(404);
	// temporary, since another deck may take the old name
	if (!found.current) redirect(302, `/marketplace/${encodeURIComponent(found.slug)}${url.search}`);
	// why it was taken down is the admin's to see here, the author's on their
	// own page
	if (!locals.isAdmin) mpDeck.takenDownReason = null;

	return {
		mpDeck,
		ownership,
		contents: await marketplace.getDeckContents(found.id),
		previewCards: await marketplace.getDeckPreviewCards(found.id),
		reviews: await marketplace.getReviews(found.id, locals.userId),
		isAdmin: locals.isAdmin,
		unrefunded: locals.isAdmin && mpDeck.removed ? await marketplace.getUnrefunded(found.id) : [],
		// the page is the deck's: its name is the title
		pageTitle: mpDeck.name
	}
}

// a form posts a text area's line breaks as \r\n
const text = value => value?.toString().replace(/\r\n/g, "\n").trim();

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// a page open since a rename posts to the deck's old name, which still finds it
const deckOf = async params => {
	const deck = await marketplace.findDeckBySlug(params.slug);
	if (!deck) error(404);
	return deck;
}

const deckPage = deck => `/marketplace/${encodeURIComponent(deck.slug)}`;

const tell = async (email, subject, message) => {
	if (!email) return;
	await sendMail({
		to: email,
		replyTo: supportEmail(),
		subject,
		text: message,
		html: message.split("\n\n").map(line => `<p>${line.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>`).join("")
	}).catch(err => console.error("moderation email failed", err));
}

const tellAuthor = (deck, message) => tell(deck.authorEmail, `Your marketplace deck: ${deck.name}`, message);

// whoever wrote a removed review or response is sent why, and what it said
const tellWriter = (removed, what, reason) => tell(
	removed.email,
	`Your ${what} "${removed.deckName}"`,
	`We have removed your ${what} "${removed.deckName}" from Chesscards: ${reason}\n\nIt said: ${removed.text}\n\nIf you think this is wrong, reply to this email.`
);

// the review actions are also posted to from the Deck tab of someone who has
// the deck (DeckReviews), which shows the same reviews
export const actions = {
	// free decks, the author's own and decks bought before come straight in;
	// anything else goes through Stripe Checkout
	getDeck: async ({ request, params, locals, url }) => {
		if (!locals.userId) {
			redirect(303, `/login?redirect_to=${url.pathname}`);
		}
		const { id } = await deckOf(params);
		const deck = await marketplace.getDeckForSale(id);
		if (!deck) error(404);
		const { owned, inLibrary } = await marketplace.getOwnership(locals.userId, id);
		if (!deck.for_sale && !owned) error(404);
		if (inLibrary) return fail(400, { errors: ["You already have this deck"] });

		// the author, whose deck it was published from is gone, gets a deck of
		// their own again, not a buyer's copy
		if (deck.user_id === locals.userId) {
			if (!await marketplace.restoreAuthorDeck(locals.userId, id)) return fail(400, { errors: ["You already have this deck"] });
			redirect(303, "/my-flashcards");
		}

		if (owned || deck.price_cents === 0) {
			try {
				await marketplace.createDeckInstance(locals.userId, id);
			} catch (err) {
				return fail(400, { errors: [err.message] });
			}
			redirect(303, "/my-flashcards");
		}

		const checkoutUrl = await payments.createCheckout({ user: locals.user, deck });
		redirect(303, checkoutUrl);
	},

	takeDown: async ({ request, params, locals }) => {
		if (!locals.isAdmin) error(404);
		const reason = text((await request.formData()).get("reason"));
		if (!reason) return fail(400, { errors: ["Write why the deck is taken down; the author is sent it"] });
		const found = await deckOf(params);
		const deck = await marketplace.setTakenDown(found.id, reason);
		if (!deck) return fail(400, { errors: ["The deck was removed for everyone"] });
		await tellAuthor(deck, `We have taken "${deck.name}" off the Chesscards marketplace: ${reason}\n\nThose who have the deck keep it. If you think this is wrong, reply to this email.`);
		redirect(303, deckPage(found));
	},

	restore: async ({ params, locals }) => {
		if (!locals.isAdmin) error(404);
		const found = await deckOf(params);
		const deck = await marketplace.setTakenDown(found.id, null);
		if (!deck) return fail(400, { errors: ["The deck was removed for everyone"] });
		await tellAuthor(deck, `"${deck.name}" is back on the Chesscards marketplace.`);
		redirect(303, deckPage(found));
	},

	// for stolen work and the like: refunds everyone and takes the deck from
	// every library. Posted again for a removed deck, it retries the refunds
	// that failed.
	removeForEveryone: async ({ request, params, locals }) => {
		if (!locals.isAdmin) error(404);
		const reason = text((await request.formData()).get("reason"));
		const found = await deckOf(params);
		if (!reason && !(await marketplace.getDeckForSale(found.id))?.removed) {
			return fail(400, { errors: ["Write why the deck is removed; the author and everyone who has it are sent it"] });
		}
		const removal = await payments.removeForEveryone(found.id, reason);
		if (!removal) error(404);
		if (removal.first) {
			const refunds = removal.refunded + removal.failed > 0 ? "Those who bought it are refunded, and your share of those sales is taken back from your payouts. " : "";
			await tellAuthor(removal, `We have removed "${removal.name}" from Chesscards for everyone who had it: ${removal.reason}\n\n${refunds}The deck in your own flashcards stays. If you think this is wrong, reply to this email.`);
		}
		redirect(303, deckPage(found));
	},

	// a first review, or the rewrite of one posted a moment ago
	saveReview: async ({ request, params, locals, url }) => {
		if (!locals.userId) {
			redirect(303, `/login?redirect_to=${url.pathname}`);
		}
		const data = await request.formData();

		const recommended = data.get("recommended");
		if (recommended !== "true" && recommended !== "false") {
			return fail(400, { errors: ["Choose whether you recommend the deck"] });
		}
		// a thumb alone says little: the reason goes with it, as on Steam
		const body = text(data.get("body"));
		if (!body) {
			return fail(400, { errors: ["Write why you do or don't recommend the deck"] });
		}
		if (body.length > 5000) {
			return fail(400, { errors: ["A review can be at most 5000 characters"] });
		}

		const saved = await marketplace.saveReview(locals.userId, (await deckOf(params)).id, {
			recommended: recommended === "true",
			body
		});
		if (saved === "locked") {
			return fail(403, { errors: ["A review can be edited for 5 minutes after it is posted. Delete it to write a new one."] });
		}
		if (saved === "refused") {
			return fail(403, { errors: ["Only someone who has the deck, and did not write it, can review it"] });
		}
	},

	deleteReview: async ({ params, locals, url }) => {
		if (!locals.userId) {
			redirect(303, `/login?redirect_to=${url.pathname}`);
		}
		const deleted = await marketplace.deleteReview(locals.userId, (await deckOf(params)).id);
		if (!deleted) {
			return fail(404, { errors: ["You have no review of this deck"] });
		}
	},

	// A report of a review, or of the author's response to one: emailed to
	// support, who answer by replying. Needs no account, as EU law lets anyone
	// report illegal content.
	report: async ({ request, params, locals, url, getClientAddress }) => {
		const data = await request.formData();
		const what = data.get("what") === "response" ? "response" : "review";
		const problem = text(data.get("problem"));
		if (!problem) return fail(400, { errors: [`Write what is wrong with the ${what}`] });
		if (problem.length > 5000) return fail(400, { errors: ["A report can be at most 5000 characters"] });
		const email = locals.user?.email ?? text(data.get("email"));
		if (!z.email().safeParse(email).success) return fail(400, { errors: ["Write your email, so we can answer you"] });

		const deck = await deckOf(params);
		const reviewId = data.get("reviewId")?.toString() ?? "";
		const review = UUID.test(reviewId) && await marketplace.getReportedReview(deck.id, reviewId);
		const said = what === "response" ? review?.authorResponse : review?.body;
		if (!said) return fail(404, { errors: [`The ${what} is no longer there`] });
		if (!takeReport([locals.userId ?? getClientAddress(), email.toLowerCase()])) {
			return fail(429, { errors: ["You have sent several reports in the last hour. Please try again later."] });
		}

		const about = what === "response" ? `the author's response to ${review.author}'s review` : `${review.author}'s review`;
		try {
			await sendMail({
				to: supportEmail(),
				replyTo: email,
				subject: `Report: a ${what} on ${review.deckName}`,
				text: `${email} reports ${about} of "${review.deckName}":\n\n${problem}\n\nThe ${what} says:\n\n${said}\n\n${url.origin}${deckPage(deck)}#review-${reviewId}`
			});
		} catch (err) {
			console.error("report email failed", err);
			return fail(500, { errors: ["The report could not be sent. Please try again."] });
		}
		// without their own words: the address is unchecked, and mustn't carry
		// a stranger's text to someone else
		await tell(email, "We have received your report", `Thank you for reporting a ${what} on Chesscards. We will look at it and email you what we decide.`);
	},

	// moderation: an admin takes down anyone's review, or the author's
	// response to one
	removeReview: async ({ request, params, locals }) => {
		if (!locals.isAdmin) return fail(403, { errors: ["Only an admin can remove a review"] });
		const data = await request.formData();
		const reason = text(data.get("reason"));
		if (!reason) return fail(400, { errors: ["Write why the review is removed; whoever wrote it is sent it"] });
		const reviewId = data.get("reviewId")?.toString() ?? "";
		const removed = UUID.test(reviewId) && await marketplace.removeReview((await deckOf(params)).id, reviewId);
		if (!removed) return fail(404, { errors: ["No such review"] });
		await tellWriter(removed, "review of", reason);
	},

	removeResponse: async ({ request, params, locals }) => {
		if (!locals.isAdmin) return fail(403, { errors: ["Only an admin can remove a response"] });
		const data = await request.formData();
		const reason = text(data.get("reason"));
		if (!reason) return fail(400, { errors: ["Write why the response is removed; the author is sent it"] });
		const reviewId = data.get("reviewId")?.toString() ?? "";
		const removed = UUID.test(reviewId) && await marketplace.removeReviewResponse((await deckOf(params)).id, reviewId);
		if (!removed) return fail(404, { errors: ["No such response"] });
		await tellWriter(removed, "response to a review of", reason);
	},

	vote: async ({ request, params, locals, url }) => {
		if (!locals.userId) {
			redirect(303, `/login?redirect_to=${url.pathname}`);
		}
		const data = await request.formData();

		const value = Number(data.get("value"));
		if (![-1, 0, 1].includes(value)) {
			return fail(400, { errors: ["Invalid vote"] });
		}
		const reviewId = data.get("reviewId")?.toString() ?? "";
		const voted = UUID.test(reviewId)
			&& await marketplace.setReviewVote(locals.userId, (await deckOf(params)).id, reviewId, value);
		if (!voted) {
			return fail(400, { errors: ["You can't vote on this review"] });
		}
	},

	// the deck author's reply to a review; an empty one takes it down
	respond: async ({ request, params, locals, url }) => {
		if (!locals.userId) {
			redirect(303, `/login?redirect_to=${url.pathname}`);
		}
		const data = await request.formData();

		const response = text(data.get("response")) || null;
		if (response && response.length > 5000) {
			return fail(400, { errors: ["A response can be at most 5000 characters"] });
		}
		const reviewId = data.get("reviewId")?.toString() ?? "";
		const saved = UUID.test(reviewId)
			&& await marketplace.setReviewResponse(locals.userId, (await deckOf(params)).id, reviewId, response);
		if (!saved) {
			return fail(403, { errors: ["Only the deck's author can respond to its reviews"] });
		}
	}
}
