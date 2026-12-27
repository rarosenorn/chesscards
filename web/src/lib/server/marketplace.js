import { pool } from "./pool.js"
import { deckOutline } from "../deck-tree.js"
import { createEmptyCard } from "ts-fsrs"
import { slugify, RESERVED_SLUGS } from "../slug.js"

const themes = ["openings", "endgames", "tactics", "strategy"];

// how many reviews a deck has and how many of them recommend it: two columns
// for any query that has marketplace_decks as md (ReviewCounts shows them)
const REVIEW_COUNTS = `
	(select count(*) from marketplace_reviews r where r.marketplace_deck_id = md.id)::int "reviewCount",
	(select count(*) from marketplace_reviews r where r.marketplace_deck_id = md.id and r.recommended)::int "recommendCount"`;

// Latest upload request for a deck, or undefined
const getUploadRequestForDeck = async (userId, deckId) => {
	const { rows } = await pool.query(`
		select id, name, theme, status, rejection_reason "rejectionReason", created_at "createdAt"
		from marketplace_upload_requests
		where deck_id = $1 and user_id = $2
		order by created_at desc
		limit 1`,
		[deckId, userId]
	);

	return rows[0];
}

// The decks a request would publish: the deck asked for and every deck of
// the user's own inside it, as a recursive CTE named `under` over the deck
// id given as `deck` (an SQL expression).
const under = deck => `under(id) as (
	select ${deck}
	union all
	select d.id from decks d join under on d.parent_id = under.id
)`;

// What publishing a deck would take with it: how many cards are under it,
// and whether a marketplace deck taken sits anywhere inside it, which is not
// the user's to publish.
const publishable = async (client, deckId) => {
	const { rows: [found] } = await client.query(`
		with recursive ${under("$1::uuid")}
		select (select count(*) from cards c where c.deck_id in (select id from under))::int "cardCount",
			exists (select 1 from marketplace_deck_instances i where i.parent_id in (select id from under)) "holdsTaken"`,
		[deckId]);
	return found;
}

// Why a name can't be a marketplace deck's, or null. Another deck's slug
// from before a rename is free to take.
const nameProblem = async (name, exceptDeckId = null) => {
	const slug = slugify(name);
	if (!slug) return "A name needs a letter or a digit";
	if (RESERVED_SLUGS.includes(slug)) return "A marketplace deck can't have this name";
	const { rows: [taken] } = await pool.query(
		"select name from marketplace_decks where slug = $1 and id is distinct from $2::uuid",
		[slug, exceptDeckId]
	);
	return taken ? `There is already a marketplace deck named "${taken.name}"` : null;
}

// The deck a slug leads to, its own or one it had before a rename; current
// says which.
const findDeckBySlug = async slug => {
	const { rows: [deck] } = await pool.query(`
		select md.id, md.slug, md.slug = $1 current
		from marketplace_decks md
		where md.slug = $1 or md.id = (select marketplace_deck_id from marketplace_old_slugs where slug = $1)
		order by md.slug = $1 desc
		limit 1`,
		[slug]
	);
	return deck;
}

// Creates a pending upload request. A null image is the deck's own
// thumbnail. Throws if the user doesn't own the deck, nothing is under it, a
// marketplace deck taken sits inside it, or a pending/approved request
// already exists.
const createUploadRequest = async (userId, deckId, { name, description, theme, price, image, imageType, previewCardIds, authorTermsVersion }) => {
	const { rows } = await pool.query(
		"select d.image is not null has_image from decks d where d.id = $1 and d.user_id = $2",
		[deckId, userId]
	);
	if (!rows[0]) throw new Error("Unauthorized");
	const { cardCount, holdsTaken } = await publishable(pool, deckId);
	if (cardCount === 0) throw new Error("Deck has no cards");
	if (holdsTaken) throw new Error("A deck with a marketplace deck inside it cannot be published");
	if (!image && !rows[0].has_image) throw new Error("A thumbnail image is required");
	const problem = await nameProblem(name);
	if (problem) throw new Error(problem);

	const existing = await getUploadRequestForDeck(userId, deckId);
	if (existing?.status === "pending" || existing?.status === "approved") {
		throw new Error("A request already exists for this deck");
	}

	// keep only ids that are cards under this deck, preserving the given order
	const { rows: deckCards } = await pool.query(
		`with recursive ${under("$1::uuid")} select id from cards where deck_id in (select id from under)`,
		[deckId]
	);
	const deckCardIds = new Set(deckCards.map(row => row.id));
	const preview = (previewCardIds ?? []).filter(id => deckCardIds.has(id));

	const { rows: inserted } = await pool.query(
		`insert into marketplace_upload_requests(deck_id, user_id, name, description, theme, price, image, image_type, preview_card_ids, author_terms_version)
		select d.id, d.user_id, $3, $4, $5, $6, coalesce($7, d.image), coalesce($8, d.image_type), $9, $10
		from decks d where d.id = $1 and d.user_id = $2
		returning id, name, theme, status`,
		// the description as JSON text, as pg would send its blocks array as a postgres array
		[deckId, userId, name, JSON.stringify(description), theme, price, image, imageType, preview, authorTermsVersion]
	);

	return inserted[0];
}

const getPendingUploadRequests = async () => {
	const { rows } = await pool.query(`
		select r.id, r.name, r.theme, r.price, r.created_at "createdAt", u.email,
			(with recursive ${under("r.deck_id")} select count(*) from cards c where c.deck_id in (select id from under))::int "cardCount"
		from marketplace_upload_requests r
		join "user" u on u.id = r.user_id
		where r.status = 'pending'
		order by r.created_at`
	);

	return rows;
}

// The request with what approving it would publish, for the admin to look
// through: the cards under the deck, in its reading order (articles among
// them) — the ones approveUploadRequest copies.
const getUploadRequestWithCards = async requestId => {
	const { rows: [request] } = await pool.query(`
		select r.id, r.deck_id, r.status, r.theme, r.name, r.description, r.price, r.preview_card_ids "previewCardIds", u.email
		from marketplace_upload_requests r
		join "user" u on u.id = r.user_id
		where r.id = $1`,
		[requestId]
	);
	if (!request) return undefined;

	const { rows: decks } = await pool.query(`
		with recursive ${under("$1::uuid")}
		select d.id, case when d.id = $1 then null else d.parent_id end parent_id, d.name, d.position
		from decks d where d.id in (select id from under)`, [request.deck_id]);
	const outline = deckOutline(decks);
	const order = new Map(outline.map(({ deck }, index) => [deck.id, index]));
	const { rows: cards } = await pool.query(`
		select c.id, c.deck_id, c.position, c.front, c.back, c.card_type from cards c where c.deck_id = any($1::uuid[])`,
		[decks.map(deck => deck.id)]);
	cards.sort((a, b) => order.get(a.deck_id) - order.get(b.deck_id) || a.position - b.position);

	const { deck_id, ...shown } = request;
	return {
		...shown,
		cards: cards.map(({ id, front, back, card_type }) => ({ id, front, back, card_type }))
	};
}

// The pending request's thumbnail, for the admin review page
const getUploadRequestImage = async requestId => {
	const { rows } = await pool.query(
		'select image, image_type "imageType" from marketplace_upload_requests where id = $1',
		[requestId]
	);

	return rows[0];
}

// The cards chosen for a marketplace deck's public preview, in preview order
const getDeckPreviewCards = async marketplaceDeckId => {
	const { rows } = await pool.query(`
		select id, front, coalesce(back, '[]'::jsonb) back, card_type
		from marketplace_cards
		where marketplace_deck_id = $1 and preview_order is not null
		order by preview_order`,
		[marketplaceDeckId]
	);

	return rows;
}

// The decks inside a marketplace deck, each with the count of its own
// cards, for the contents outline on its page
const getDeckContents = async marketplaceDeckId => {
	const { rows } = await pool.query(`
		select ms.id, ms.parent_id, ms.name, ms.position,
			(select count(*) from marketplace_cards mc where mc.subdeck_id = ms.id)::int cards
		from marketplace_subdecks ms
		where ms.marketplace_deck_id = $1`,
		[marketplaceDeckId]
	);

	return rows;
}

// A marketplace deck's thumbnail, and whether it is for anyone to see
const getDeckImage = async marketplaceDeckId => {
	const { rows } = await pool.query(
		`select image, image_type "imageType", ${FOR_SALE} "forSale" from marketplace_decks md where id = $1`,
		[marketplaceDeckId]
	);

	return rows[0];
}

// Copies the deck and its cards (as of now) into the marketplace tables and
// marks the request approved, all in one transaction.
const approveUploadRequest = async requestId => {
	const client = await pool.connect();
	try {
		await client.query("begin");
		const { rows: [request] } = await client.query(`
			select deck_id, user_id, name, description, theme, price, image, image_type, preview_card_ids, author_terms_version
			from marketplace_upload_requests
			where id = $1 and status = 'pending'
			for update`,
			[requestId]
		);
		if (!request) throw new Error("Request not found or not pending");
		// the deck may have taken one in since it was asked for
		if ((await publishable(client, request.deck_id)).holdsTaken) {
			throw new Error("A deck with a marketplace deck inside it cannot be published");
		}
		const slug = slugify(request.name);
		if (!slug || RESERVED_SLUGS.includes(slug)) throw new Error("A marketplace deck can't have this name");
		await client.query("delete from marketplace_old_slugs where slug = $1", [slug]);

		const { rows: [mpDeck] } = await client.query(
			// reviews in order is read at the top of the list, so a deck published
			// from inside another takes it from the deck at the top; its tactic
			// ladder is the nearest one set, its own or a deck's above
			`insert into marketplace_decks(user_id, name, slug, description, price, theme, image, image_type, in_order, reviews_in_order, tactic_ladder, deck_id, author_terms_version)
			 select $1, $2, $10, $3, $4, $5, $6, $7, d.in_order, (
				with recursive up(id, parent_id, reviews_in_order) as (
					select d.id, d.parent_id, d.reviews_in_order
					union all
					select above.id, above.parent_id, above.reviews_in_order from decks above join up on above.id = up.parent_id
				)
				select reviews_in_order from up where parent_id is null
			 ), (
				with recursive up(parent_id, tactic_ladder, depth) as (
					select d.parent_id, d.tactic_ladder, 0
					union all
					select above.parent_id, above.tactic_ladder, up.depth + 1 from decks above join up on above.id = up.parent_id
				)
				select tactic_ladder from up where tactic_ladder is not null order by depth limit 1
			 ), d.id, $9 from decks d where d.id = $8 returning id`,
			// the description as JSON text, as pg would send its blocks array as a postgres array
			[request.user_id, request.name, JSON.stringify(request.description), request.price, request.theme, request.image, request.image_type, request.deck_id, request.author_terms_version, slug]
		);
		// The decks inside it travel with the cards, each with its in order /
		// mixed and its tactic ladder. Every one gets its new id up front (copies),
		// so a copy can name its parent's copy (none for those directly
		// inside the published deck) and each card its deck's (none for the
		// published deck's own), all in the one statement. array_position
		// gives the preview cards their requested order and leaves
		// non-preview cards (and since-deleted preview ids) at null.
		await client.query(`
			with recursive inside(id, parent_id, name, position, in_order, tactic_ladder) as (
				select id, null::uuid, name, position, in_order, tactic_ladder from decks where parent_id = $2
				union all
				select d.id, d.parent_id, d.name, d.position, d.in_order, d.tactic_ladder from decks d join inside on d.parent_id = inside.id
			), copies as (
				select inside.*, gen_random_uuid() copy_id from inside
			), copied_decks as (
				insert into marketplace_subdecks(id, marketplace_deck_id, parent_id, name, position, in_order, tactic_ladder)
				select copy.copy_id, $1, parent.copy_id, copy.name, copy.position, copy.in_order, copy.tactic_ladder
				from copies copy
				left join copies parent on parent.id = copy.parent_id
			)
			insert into marketplace_cards(marketplace_deck_id, subdeck_id, position, front, back, preview_order, card_type)
			select $1, copy.copy_id, c.position, c.front, c.back, array_position($3::uuid[], c.id), c.card_type
			from cards c
			left join copies copy on copy.id = c.deck_id
			where c.deck_id = $2 or copy.id is not null`,
			[mpDeck.id, request.deck_id, request.preview_card_ids]
		);
		await client.query(
			"update marketplace_upload_requests set status = 'approved' where id = $1",
			[requestId]
		);
		await client.query("commit");
		return mpDeck.id;
	} catch (err) {
		await client.query("rollback");
		throw err;
	} finally {
		client.release();
	}
}

const rejectUploadRequest = async (requestId, reason) => {
	const { rowCount } = await pool.query(
		"update marketplace_upload_requests set status = 'rejected', rejection_reason = $2 where id = $1 and status = 'pending'",
		[requestId, reason]
	);

	return rowCount === 1;
}

// a refusal the author is told of, as against a failure they are not
const refusal = message => Object.assign(new Error(message), { refusal: true });

// What a change request asks for, by the names the author and admin see
const changedParts = request => [
	request.name != null && "name",
	request.has_image && "thumbnail",
	request.description != null && "description",
	request.preview_card_ids != null && "sample cards"
].filter(Boolean);

// The author's changes to their deck's page, for an admin to approve: a new
// name, thumbnail (image and imageType), description or sample cards
// (marketplace card ids of the deck, in order); keepPendingImage keeps the
// thumbnail of the request waiting. Only what differs from the page is
// kept, and it replaces a request waiting already; nothing differing takes
// that one back. False when the deck isn't theirs; throws a refusal when
// nothing would change or the name can't be the deck's.
const requestChanges = async (userId, marketplaceDeckId, { name, description, image, imageType, keepPendingImage = false, previewCardIds }) => {
	const { rows: [deck] } = await pool.query(`
		select md.name = $3 "sameName", md.description = $4::jsonb "sameDescription",
			array(select id from marketplace_cards where marketplace_deck_id = md.id and preview_order is not null order by preview_order) "previewIds",
			array(select id from marketplace_cards where marketplace_deck_id = md.id) "cardIds"
		from marketplace_decks md where md.id = $1 and md.user_id = $2`,
		// the description as JSON text, as pg would send its blocks array as a postgres array
		[marketplaceDeckId, userId, name ?? null, description == null ? null : JSON.stringify(description)]
	);
	if (!deck) return false;
	const newName = name != null && !deck.sameName ? name : null;
	if (newName) {
		const problem = await nameProblem(newName, marketplaceDeckId);
		if (problem) throw refusal(problem);
	}
	const newDescription = description != null && !deck.sameDescription ? JSON.stringify(description) : null;
	// only the deck's own cards, in the order given, each once
	const cardIds = new Set(deck.cardIds);
	const preview = previewCardIds && [...new Set(previewCardIds)].filter(id => cardIds.has(id));
	const newPreview = preview && preview.join() !== deck.previewIds.join() ? preview : null;
	// the thumbnail asked for before, unless another is chosen now
	if (!image && keepPendingImage) {
		({ rows: [{ image, imageType } = {}] } = await pool.query(
			"select image, image_type \"imageType\" from marketplace_change_requests where marketplace_deck_id = $1 and status = 'pending' and image is not null",
			[marketplaceDeckId]
		));
	}
	const newImage = image ?? null;
	// the page as it is: the changes waiting are taken back, and with them
	// any rejection before them, which would otherwise show again
	if (newName == null && newDescription == null && newPreview == null && newImage == null) {
		const { rows: [taken] } = await pool.query(`
			with pending as (
				select 1 from marketplace_change_requests where marketplace_deck_id = $1 and status = 'pending'
			), gone as (
				delete from marketplace_change_requests
				where marketplace_deck_id = $1 and status <> 'approved' and exists (select 1 from pending)
				returning 1
			)
			select count(*)::int n from gone`, [marketplaceDeckId]);
		if (taken.n === 0) throw refusal("Nothing is changed");
		return true;
	}
	// a replaced request takes a new id, so an admin who opened the one
	// before can't approve what they haven't seen
	await pool.query(`
		insert into marketplace_change_requests(marketplace_deck_id, name, description, image, image_type, preview_card_ids)
		values ($1, $2, $3, $4, $5, $6)
		on conflict (marketplace_deck_id) where status = 'pending'
		do update set id = gen_random_uuid(), name = excluded.name, description = excluded.description, image = excluded.image,
			image_type = excluded.image_type, preview_card_ids = excluded.preview_card_ids, created_at = now()`,
		[marketplaceDeckId, newName, newDescription, newImage, newImage ? imageType : null, newPreview]
	);
	return true;
}

// The changes waiting for an admin, or the last ones rejected; none once
// they are approved. With the proposed values, so asking again starts from
// them.
const getChangeRequest = async marketplaceDeckId => {
	const { rows: [request] } = await pool.query(`
		select id, name, description, image is not null has_image, preview_card_ids, status,
			rejection_reason "rejectionReason", created_at "createdAt"
		from marketplace_change_requests
		where marketplace_deck_id = $1
		order by created_at desc
		limit 1`,
		[marketplaceDeckId]
	);
	if (!request || request.status === "approved") return undefined;
	return {
		id: request.id,
		status: request.status,
		rejectionReason: request.rejectionReason,
		createdAt: request.createdAt,
		parts: changedParts(request),
		name: request.name,
		description: request.description,
		hasImage: request.has_image,
		previewCardIds: request.preview_card_ids
	};
}

const getPendingChangeRequests = async () => {
	const { rows } = await pool.query(`
		select r.id, r.name, r.description, r.image is not null has_image, r.preview_card_ids,
			md.name "currentName", md.slug, u.email, r.created_at "createdAt"
		from marketplace_change_requests r
		join marketplace_decks md on md.id = r.marketplace_deck_id
		join "user" u on u.id = md.user_id
		where r.status = 'pending'
		order by r.created_at`
	);
	return rows.map(row => ({
		id: row.id, currentName: row.currentName, slug: row.slug, email: row.email, createdAt: row.createdAt,
		name: row.name, parts: changedParts(row)
	}));
}

// A pending request with the deck as it is and its cards, for the admin to
// set side by side
const getChangeRequestForReview = async requestId => {
	const { rows: [request] } = await pool.query(`
		select r.id, r.marketplace_deck_id "deckId", r.name, r.description, r.image is not null has_image,
			r.preview_card_ids, r.status, md.name "currentName", md.slug, md.description "currentDescription", u.email
		from marketplace_change_requests r
		join marketplace_decks md on md.id = r.marketplace_deck_id
		left join "user" u on u.id = md.user_id
		where r.id = $1`,
		[requestId]
	);
	if (!request) return undefined;
	const cards = await getDeckCards(request.deckId);
	const byId = new Map(cards.map(card => [card.id, card]));
	return {
		id: request.id,
		status: request.status,
		email: request.email,
		slug: request.slug,
		parts: changedParts(request),
		name: request.name,
		currentName: request.currentName,
		description: request.description,
		currentDescription: request.currentDescription,
		hasImage: request.has_image,
		previewCards: request.preview_card_ids?.map(id => byId.get(id)).filter(Boolean) ?? null,
		currentPreviewCards: await getDeckPreviewCards(request.deckId)
	};
}

// A change request's new thumbnail
const getChangeRequestImage = async requestId => {
	const { rows: [image] } = await pool.query(`
		select r.image, r.image_type "imageType", md.user_id "authorId"
		from marketplace_change_requests r join marketplace_decks md on md.id = r.marketplace_deck_id
		where r.id = $1 and r.image is not null`,
		[requestId]
	);
	return image;
}

// The deck's page takes the changes asked for and nothing else. A new name
// takes a new slug, and the slug until now goes on leading to the deck
// until another deck takes it.
const approveChangeRequest = requestId => inTransaction(async client => {
	const { rows: [request] } = await client.query(`
		select r.marketplace_deck_id "deckId", r.name, r.description, r.image, r.image_type "imageType",
			r.preview_card_ids "previewCardIds", md.slug
		from marketplace_change_requests r
		join marketplace_decks md on md.id = r.marketplace_deck_id
		where r.id = $1 and r.status = 'pending' and md.user_id is not null
		for update`,
		[requestId]
	);
	if (!request) throw new Error("Request not found or not pending");
	if (request.name != null) {
		const slug = slugify(request.name);
		if (!slug || RESERVED_SLUGS.includes(slug)) throw new Error("A marketplace deck can't have this name");
		if (slug !== request.slug) {
			await client.query("delete from marketplace_old_slugs where slug = $1", [slug]);
			await client.query(`
				insert into marketplace_old_slugs(slug, marketplace_deck_id) values ($1, $2)
				on conflict (slug) do update set marketplace_deck_id = excluded.marketplace_deck_id`,
				[request.slug, request.deckId]
			);
		}
		await client.query("update marketplace_decks set name = $2, slug = $3 where id = $1", [request.deckId, request.name, slug]);
	}
	if (request.description != null) {
		await client.query("update marketplace_decks set description = $2 where id = $1",
			[request.deckId, JSON.stringify(request.description)]);
	}
	if (request.image != null) {
		await client.query("update marketplace_decks set image = $2, image_type = $3 where id = $1",
			[request.deckId, request.image, request.imageType]);
	}
	if (request.previewCardIds != null) {
		await client.query(
			"update marketplace_cards set preview_order = array_position($2::uuid[], id) where marketplace_deck_id = $1",
			[request.deckId, request.previewCardIds]);
	}
	await client.query("update marketplace_change_requests set status = 'approved' where id = $1", [requestId]);
});

const rejectChangeRequest = async (requestId, reason) => {
	const { rowCount } = await pool.query(
		"update marketplace_change_requests set status = 'rejected', rejection_reason = $2 where id = $1 and status = 'pending'",
		[requestId, reason]
	);
	return rowCount === 1;
}

// A marketplace deck's cards in its reading order — its own first, then each
// deck inside it as its outline reads — for choosing sample cards from
const getDeckCards = async marketplaceDeckId => {
	const { rows: subdecks } = await pool.query(
		"select id, parent_id, name, position from marketplace_subdecks where marketplace_deck_id = $1",
		[marketplaceDeckId]
	);
	const order = new Map(deckOutline(subdecks).map(({ deck }, index) => [deck.id, index]));
	const { rows: cards } = await pool.query(
		"select id, subdeck_id, position, front, coalesce(back, '[]'::jsonb) back, card_type from marketplace_cards where marketplace_deck_id = $1",
		[marketplaceDeckId]
	);
	const rank = card => card.subdeck_id == null ? -1 : order.get(card.subdeck_id) ?? Infinity;
	cards.sort((a, b) => rank(a) - rank(b) || a.position - b.position);
	return cards.map(({ id, front, back, card_type }) => ({ id, front, back, card_type }));
}

// The author's deck as its page shows it, for asking for changes to it
const getDeckForChanges = async (userId, marketplaceDeckId) => {
	const { rows: [deck] } = await pool.query(`
		select md.id, md.slug, md.name, md.description,
			array(select id from marketplace_cards where marketplace_deck_id = md.id and preview_order is not null order by preview_order) "previewCardIds"
		from marketplace_decks md where md.id = $1 and md.user_id = $2`,
		[marketplaceDeckId, userId]
	);
	return deck;
}

// anyone's Get but the author's own: a paid deck's sales, a free deck's
// downloads
const SALE = `p.user_id is distinct from md.user_id`;

// The author's marketplace decks with how each is doing, and their upload
// requests still waiting or turned down
const getAuthorDecks = async userId => {
	const { rows: listed } = await pool.query(`
		select md.id, md.slug, md.name, md.price, md.on_sale "onSale", md.taken_down_reason "takenDownReason",
			md.removed_at is not null removed, to_char(md.listed_at at time zone 'UTC', 'YYYY-MM-DD') "listedDay",
			(select count(*) from purchases p where p.marketplace_deck_id = md.id and ${SALE})::int sales,
			(select count(*) from purchases p where p.marketplace_deck_id = md.id and ${SALE} and p.refunded_at is not null)::int refunds,
			${REVIEW_COUNTS}
		from marketplace_decks md
		where md.user_id = $1
		order by md.name`,
		[userId]
	);
	const decks = await Promise.all(listed.map(async deck => ({ ...deck, changes: await getChangeRequest(deck.id) })));
	// a deck's latest request, unless it went through
	const { rows: requests } = await pool.query(`
		select * from (
			select distinct on (r.deck_id) r.id, r.name, r.price, r.status,
				r.rejection_reason "rejectionReason", r.created_at "createdAt"
			from marketplace_upload_requests r
			where r.user_id = $1
			order by r.deck_id, r.created_at desc
		) latest
		where status <> 'approved'
		order by "createdAt" desc`,
		[userId]
	);
	return { decks, requests };
}

const rememberSalesRange = async (userId, preset) => {
	await pool.query('update "user" set "salesRange" = $1 where id = $2', [preset, userId]);
}

// The author's paid sales and refunds in [from, to), latest first, a refund
// a row of its own on the day it was made: the buyer's country but nothing
// about who they are
const getAuthorSales = async (userId, from, to, marketplaceDeckId = null) => {
	const columns = `p.id, md.name "deckName", md.slug, p.country, p.price_cents "priceCents",
		p.tax_cents "taxCents", p.tax_rate::float8 "taxRate", p.fee_cents "feeCents",
		p.author_share_cents "shareCents", p.refunded_at is not null refunded`;
	const paid = `purchases p join marketplace_decks md on md.id = p.marketplace_deck_id
		where md.user_id = $1 and ${SALE} and p.price_cents > 0 and ($4::uuid is null or md.id = $4)`;
	// no from or to: all time
	const within = at => `${at} >= coalesce($2::timestamptz, '-infinity') and ${at} < coalesce($3::timestamptz, 'infinity')`;
	const { rows } = await pool.query(`
		select 'sale' kind, p.created_at "at", ${columns} from ${paid} and ${within("p.created_at")}
		union all
		select 'refund' kind, p.refunded_at "at", ${columns} from ${paid} and ${within("p.refunded_at")}
		order by "at" desc`,
		[userId, from, to, marketplaceDeckId]
	);
	return rows;
}

const FOR_SALE = "(md.on_sale and md.taken_down_reason is null)";

// a deck removed for everyone is no one's, free or not
const OWNS = (user, deck) => `exists (select 1 from purchases p
	join marketplace_decks owned on owned.id = p.marketplace_deck_id
	where p.user_id = ${user} and p.marketplace_deck_id = ${deck} and p.refunded_at is null and owned.removed_at is null)`;

const getOwnership = async (userId, marketplaceDeckId) => {
	const { rows: [row] } = await pool.query(`
		select ${OWNS("$1", "md.id")} or md.user_id is not distinct from $1 owned,
			exists (select 1 from marketplace_deck_instances where user_id = $1 and marketplace_deck_id = md.id)
				or (md.user_id is not distinct from $1 and md.deck_id is not null) "inLibrary"
		from marketplace_decks md where md.id = $2`,
		[userId, marketplaceDeckId]
	);
	return row ?? { owned: false, inLibrary: false };
}

// the marketplace deck published from a deck of the author's own
const getListingForDeck = async (userId, deckId) => {
	const { rows: [listing] } = await pool.query(
		'select id, name, on_sale "onSale", taken_down_reason "takenDownReason", removed_at is not null removed from marketplace_decks where user_id = $1 and deck_id = $2',
		[userId, deckId]
	);
	return listing;
}

const setOnSale = async (userId, marketplaceDeckId, onSale) => {
	const { rowCount } = await pool.query(
		"update marketplace_decks set on_sale = $3 where user_id = $1 and id = $2",
		[userId, marketplaceDeckId, onSale]
	);
	return rowCount === 1;
}

// an admin's takedown, with the reason the author is sent; null restores it
// null for a deck removed for everyone, which stays down
const setTakenDown = async (marketplaceDeckId, reason) => {
	const { rows: [deck] } = await pool.query(`
		update marketplace_decks md set taken_down_reason = $2 where md.id = $1 and md.removed_at is null
		returning md.name, (select email from "user" u where u.id = md.user_id) "authorEmail"`,
		[marketplaceDeckId, reason]
	);
	return deck;
}

// anyone's payment but the author's own, a buyer's whose account is gone too
// even when the author's is
const NOT_AUTHORS = (buyer, author) => `coalesce(${buyer} <> ${author}, true)`;

// The deck removed for everyone, for good, with its reviews: the payments
// still to refund (a buyer's account may be gone) and who has it, as it was
// before. first: it was not removed already; done again, the reason stays.
const markRemoved = (marketplaceDeckId, reason) => inTransaction(async client => {
	const { rows: [deck] } = await client.query(`
		select md.id, md.name, md.user_id, md.removed_at is null first, (select email from "user" u where u.id = md.user_id) "authorEmail"
		from marketplace_decks md where md.id = $1 for update`,
		[marketplaceDeckId]
	);
	if (!deck) return null;
	if (deck.first) {
		await client.query("update marketplace_decks set removed_at = now(), taken_down_reason = $2 where id = $1", [deck.id, reason]);
	}
	const { rows: [{ taken_down_reason: removedFor }] } = await client.query("select taken_down_reason from marketplace_decks where id = $1", [deck.id]);
	const { rows: owed } = await client.query(`
		select id, user_id "userId", price_cents "priceCents", stripe_payment_intent_id "paymentIntentId"
		from purchases where marketplace_deck_id = $1 and refunded_at is null and price_cents > 0 and ${NOT_AUTHORS("user_id", "$2")}
		order by created_at`,
		[deck.id, deck.user_id]
	);
	const { rows: holders } = await client.query(`
		select u.id, u.email from "user" u
		where u.id is distinct from $2 and (
			exists (select 1 from marketplace_deck_instances i where i.user_id = u.id and i.marketplace_deck_id = $1)
			or exists (select 1 from purchases p where p.user_id = u.id and p.marketplace_deck_id = $1 and p.refunded_at is null))`,
		[deck.id, deck.user_id]
	);
	await client.query("delete from marketplace_reviews where marketplace_deck_id = $1", [deck.id]);
	return { deck: { ...deck, reason: removedFor }, owed, holders };
});

const getDeckInstances = async marketplaceDeckId => (await pool.query(
	'select id, user_id "userId" from marketplace_deck_instances where marketplace_deck_id = $1', [marketplaceDeckId])).rows;

// a removed deck's payments whose refund failed, for an admin to try again
const getUnrefunded = async marketplaceDeckId => (await pool.query(`
	select p.id, u.email, p.price_cents "priceCents" from purchases p
	join marketplace_decks md on md.id = p.marketplace_deck_id
	left join "user" u on u.id = p.user_id
	where md.id = $1 and md.removed_at is not null and p.refunded_at is null and p.price_cents > 0 and ${NOT_AUTHORS("p.user_id", "md.user_id")}
	order by p.created_at`,
	[marketplaceDeckId])).rows;

const getDeckForSale = async marketplaceDeckId => {
	const { rows: [deck] } = await pool.query(
		`select id, name, slug, user_id, ${FOR_SALE} for_sale, removed_at is not null removed, taken_down_reason, round(price * 100)::int price_cents from marketplace_decks md where id = $1`,
		[marketplaceDeckId]
	);
	return deck;
}

const getRecentPurchase = async (checkoutSessionId, userId) => {
	const { rows: [purchase] } = await pool.query(
		`select p.price_cents, p.currency, md.slug from purchases p join marketplace_decks md on md.id = p.marketplace_deck_id
		where p.stripe_checkout_session_id = $1 and p.user_id = $2 and p.refunded_at is null and p.created_at > now() - interval '10 minutes'`,
		[checkoutSessionId, userId]
	);
	return purchase;
}

const inTransaction = async work => {
	const client = await pool.connect();
	try {
		await client.query("begin");
		const result = await work(client);
		await client.query("commit");
		return result;
	} catch (err) {
		await client.query("rollback");
		throw err;
	} finally {
		client.release();
	}
}

// Creates an instance of a marketplace deck for the user, with one card
// instance per marketplace card, initialized like a brand new card. Null when
// the user has one already.
const insertDeckInstance = async (client, userId, marketplaceDeckId) => {
	// it joins the end of the top of the user's list, where their own
	// decks and the marketplace decks they have taken share the places
	const { rows: [instance] } = await client.query(
		`insert into marketplace_deck_instances(user_id, marketplace_deck_id, position)
		values($1, $2, (select coalesce(max(position), 0) + 1 from (
			select position from decks where user_id = $1 and parent_id is null
			union all
			select position from marketplace_deck_instances where user_id = $1 and parent_id is null) top))
		on conflict (user_id, marketplace_deck_id) do nothing
		returning id`,
		[userId, marketplaceDeckId]
	);
	if (!instance) return null;
	const emptyCard = createEmptyCard();
	// tactic cards and articles get null FSRS state (they're scheduled by
	// finished_at/due alone)
	await client.query(`
		insert into marketplace_card_instances(
			marketplace_deck_instance_id, marketplace_card_id, card_type,
			due, stability, difficulty, elapsed_days, scheduled_days, reps, lapses, learning_steps, state, last_review
		)
		select $1, id, card_type, $2,
			case when card_type <> 'basic' then null else $3::numeric end,
			case when card_type <> 'basic' then null else $4::numeric end,
			case when card_type <> 'basic' then null else $5::smallint end,
			case when card_type <> 'basic' then null else $6::smallint end,
			case when card_type <> 'basic' then null else $7::smallint end,
			case when card_type <> 'basic' then null else $8::smallint end,
			case when card_type <> 'basic' then null else $9::smallint end,
			case when card_type <> 'basic' then null else $10::smallint end,
			$11::timestamptz
		from marketplace_cards where marketplace_deck_id = $12`,
		[
			instance.id,
			emptyCard.due, emptyCard.stability, emptyCard.difficulty, emptyCard.elapsed_days,
			emptyCard.scheduled_days, emptyCard.reps, emptyCard.lapses, emptyCard.learning_steps,
			emptyCard.state, emptyCard.last_review,
			marketplaceDeckId
		]
	);
	return instance.id;
}

const createDeckInstance = async (userId, marketplaceDeckId) => {
	if ((await getOwnership(userId, marketplaceDeckId)).inLibrary) {
		throw new Error("You already have this deck");
	}
	return inTransaction(async client => {
		// a removal under way finishes first
		const { rowCount: there } = await client.query(
			"select 1 from marketplace_decks where id = $1 and removed_at is null for share", [marketplaceDeckId]);
		if (!there) throw new Error("This deck was removed from Chesscards");
		await client.query(`
			insert into purchases (user_id, marketplace_deck_id, price_cents)
			values ($1, $2, 0)
			on conflict (user_id, marketplace_deck_id) where refunded_at is null do nothing`,
			[userId, marketplaceDeckId]
		);
		const instanceId = await insertDeckInstance(client, userId, marketplaceDeckId);
		if (!instanceId) throw new Error("You already have this deck");
		return instanceId;
	});
}

// The author's Get of their own marketplace deck once the deck it was
// published from is deleted: a deck of their own again, rebuilt from what is
// on the marketplace (its name, thumbnail and settings, its decks inside and
// its cards, with no progress), where a Get puts a deck; the marketplace deck
// is published from it from then on. No purchase: it is theirs. Null when
// the marketplace deck isn't theirs or its deck is still there.
const restoreAuthorDeck = (userId, marketplaceDeckId) => inTransaction(async client => {
	// locked, so a second Get at the same time waits and then finds it
	// published from the deck this one makes
	const { rowCount } = await client.query(
		"select 1 from marketplace_decks where id = $1 and user_id = $2 and deck_id is null for update",
		[marketplaceDeckId, userId]
	);
	if (rowCount !== 1) return null;
	const { rows: [deck] } = await client.query(`
		insert into decks(user_id, name, description, theme, image, image_type, in_order, reviews_in_order, tactic_ladder, position)
		select md.user_id, md.name, md.description, md.theme, md.image, md.image_type, md.in_order, md.reviews_in_order, md.tactic_ladder,
			(select coalesce(max(position), 0) + 1 from (
				select position from decks where user_id = $2 and parent_id is null
				union all
				select position from marketplace_deck_instances where user_id = $2 and parent_id is null) top)
		from marketplace_decks md
		where md.id = $1 and md.user_id = $2 and md.deck_id is null
		returning id`,
		[marketplaceDeckId, userId]
	);
	if (!deck) return null;
	const emptyCard = createEmptyCard();
	// as at the approval, every deck inside gets its id up front, so a copy
	// can name its parent's (the restored deck for those directly inside)
	// and each card its deck's; tactic cards and articles get no FSRS state,
	// as a new card of theirs does
	await client.query(`
		with copies as (
			select s.*, gen_random_uuid() copy_id from marketplace_subdecks s where s.marketplace_deck_id = $1
		), copied_decks as (
			insert into decks(id, user_id, parent_id, name, position, in_order, tactic_ladder)
			select copy.copy_id, $2, coalesce(parent.copy_id, $3), copy.name, copy.position, copy.in_order, copy.tactic_ladder
			from copies copy
			left join copies parent on parent.id = copy.parent_id
		)
		insert into cards(deck_id, position, front, back, card_type,
			due, stability, difficulty, elapsed_days, scheduled_days, reps, lapses, learning_steps, state, last_review)
		select coalesce(copy.copy_id, $3), c.position, c.front, c.back, c.card_type, $4,
			case when c.card_type <> 'basic' then null else $5::numeric end,
			case when c.card_type <> 'basic' then null else $6::numeric end,
			case when c.card_type <> 'basic' then null else $7::smallint end,
			case when c.card_type <> 'basic' then null else $8::smallint end,
			case when c.card_type <> 'basic' then null else $9::smallint end,
			case when c.card_type <> 'basic' then null else $10::smallint end,
			case when c.card_type <> 'basic' then null else $11::smallint end,
			case when c.card_type <> 'basic' then null else $12::smallint end,
			$13::timestamptz
		from marketplace_cards c
		left join copies copy on copy.id = c.subdeck_id
		where c.marketplace_deck_id = $1`,
		[
			marketplaceDeckId, userId, deck.id,
			emptyCard.due, emptyCard.stability, emptyCard.difficulty, emptyCard.elapsed_days,
			emptyCard.scheduled_days, emptyCard.reps, emptyCard.lapses, emptyCard.learning_steps,
			emptyCard.state, emptyCard.last_review
		]
	);
	await client.query("update marketplace_decks set deck_id = $2 where id = $1", [marketplaceDeckId, deck.id]);
	return deck.id;
});

// A paid purchase, once Stripe has the money: the deck comes into the
// library unless it is there. "recorded" when this payment was recorded
// before; "duplicate" when the user owned the deck already.
// "removed": paid for after the deck was removed for everyone, so recorded
// to refund and not given (a refund that fails is listed on the deck's page,
// as the removal's own)
const recordPaidPurchase = (purchase) => inTransaction(async client => {
	// a removal under way finishes first
	const { rows: [deck] } = await client.query(
		"select removed_at is not null removed from marketplace_decks where id = $1 for share", [purchase.marketplaceDeckId]);
	const { rowCount } = await client.query(`
		insert into purchases (user_id, marketplace_deck_id, price_cents, currency, tax_cents, fee_cents, author_share_cents,
			stripe_checkout_session_id, stripe_payment_intent_id, terms_version, country, tax_rate)
		values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
		on conflict do nothing`,
		[purchase.userId, purchase.marketplaceDeckId, purchase.priceCents, purchase.currency, purchase.taxCents,
			purchase.feeCents, purchase.authorShareCents, purchase.checkoutSessionId, purchase.paymentIntentId,
			purchase.termsVersion, purchase.country ?? null, purchase.taxRate ?? null]
	);
	if (rowCount === 0) {
		const { rowCount: recorded } = await client.query(
			"select 1 from purchases where stripe_checkout_session_id = $1", [purchase.checkoutSessionId]);
		return recorded ? "recorded" : "duplicate";
	}
	if (deck?.removed) return "removed";
	await insertDeckInstance(client, purchase.userId, purchase.marketplaceDeckId);
	return "new";
});

// A marketplace deck instance's Deck tab: the listing as the marketplace
// shows it, which is the author's and read-only here
const getInstanceListing = async (userId, instanceId) => {
	const { rows } = await pool.query(`
		select i.id, md.id "marketplaceDeckId", md.slug, md.name, md.description, md.theme, coalesce(u.name, md.author_name) author,
			(select count(*) from marketplace_cards mc where mc.marketplace_deck_id = md.id)::int "cardCount",
			md.user_id is not distinct from i.user_id "isAuthor",
			${REVIEW_COUNTS}
		from marketplace_deck_instances i
		join marketplace_decks md on md.id = i.marketplace_deck_id
		left join "user" u on u.id = md.user_id
		where i.user_id = $1 and i.id = $2`,
		[userId, instanceId]
	);

	return rows[0];
}

// Updates FSRS state on a card instance; the join enforces ownership
const updateInstanceCardStudyState = async (userId, card) => {
	const { rowCount } = await pool.query(`
		update marketplace_card_instances ci
		set due = $1, stability = $2, difficulty = $3, elapsed_days = $4, scheduled_days = $5, reps = $6, lapses = $7, learning_steps = $8, state = $9, last_review = $10, finished_at = $11
		from marketplace_deck_instances i
		where ci.id = $12 and ci.marketplace_deck_instance_id = i.id and i.user_id = $13`,
		[card.due, card.stability, card.difficulty, card.elapsed_days, card.scheduled_days, card.reps, card.lapses, card.learning_steps, card.state, card.last_review, card.finished_at ?? null, card.id, userId]
	);

	return rowCount === 1;
}

// An article of a taken deck read: finished for good; the join enforces
// ownership
const markInstanceArticleRead = async (userId, cardId) => {
	const { rowCount } = await pool.query(`
		update marketplace_card_instances ci set last_review = now(), finished_at = now(), due = now()
		from marketplace_deck_instances i
		where ci.id = $2 and ci.marketplace_deck_instance_id = i.id and i.user_id = $1 and ci.card_type = 'article'`,
		[userId, cardId]);
	return rowCount === 1;
}

const createInstanceReviewLog = async (userId, instanceCardId, log) => {
	await pool.query(`
		insert into review_logs(user_id, marketplace_card_instance_id, rating, state, due, stability, difficulty, elapsed_days, last_elapsed_days, scheduled_days, learning_steps, review)
		values($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
		[userId, instanceCardId, log.rating, log.state, log.due, log.stability, log.difficulty, log.elapsed_days, log.last_elapsed_days, log.scheduled_days, log.learning_steps, log.review]
	)
}

// How long after posting a review can still be rewritten. Past it the text
// is fixed, so the votes and the author's response stay true to what they
// were given to; changing your mind then is deleting and writing a new one.
const EDIT_WINDOW = "interval '5 minutes'";

// A deck's reviews, most helpful first: by helpful votes less unhelpful ones,
// both of which are shown. userId (null when logged out) marks the viewer's
// own review, with how long it can still be edited (editableMs, 0 once it is
// locked), and their vote on the others. cardsStudied is how
// many of the deck's cards the reviewer has graded at least once: what Steam's
// hours played is to a game.
const getReviews = async (marketplaceDeckId, userId) => {
	const { rows } = await pool.query(`
		select r.id, r.recommended, r.body, u.name author,
			r.created_at "createdAt",
			r.author_response "authorResponse", r.author_response_at "authorResponseAt",
			coalesce(du.name, md.author_name) "deckAuthor",
			coalesce(r.user_id = $2::uuid, false) mine,
			case when r.user_id = $2::uuid
				then greatest(0, extract(epoch from r.created_at + ${EDIT_WINDOW} - now()) * 1000)::int
				else 0 end "editableMs",
			(select count(*) from marketplace_review_votes v where v.review_id = r.id and v.value = 1)::int helpful,
			(select count(*) from marketplace_review_votes v where v.review_id = r.id and v.value = -1)::int unhelpful,
			coalesce((select v.value from marketplace_review_votes v where v.review_id = r.id and v.user_id = $2::uuid), 0)::int "myVote",
			(select count(distinct rl.marketplace_card_instance_id)
				from review_logs rl
				join marketplace_card_instances ci on ci.id = rl.marketplace_card_instance_id
				join marketplace_deck_instances i on i.id = ci.marketplace_deck_instance_id
				where i.user_id = r.user_id and i.marketplace_deck_id = r.marketplace_deck_id)::int "cardsStudied"
		from marketplace_reviews r
		join "user" u on u.id = r.user_id
		join marketplace_decks md on md.id = r.marketplace_deck_id
		left join "user" du on du.id = md.user_id
		where r.marketplace_deck_id = $1
		order by coalesce((select sum(v.value) from marketplace_review_votes v where v.review_id = r.id), 0) desc,
			r.created_at desc`,
		[marketplaceDeckId, userId ?? null]
	);

	return rows;
}

// Posts the user's review of a deck, or rewrites the one they posted within
// the edit window. "saved"; "locked" when their review is past the window;
// "refused" when they do not have the deck or wrote it themselves.
const saveReview = async (userId, marketplaceDeckId, { recommended, body }) => {
	const { rowCount } = await pool.query(`
		insert into marketplace_reviews(marketplace_deck_id, user_id, recommended, body)
		select md.id, $1, $3, $4
		from marketplace_decks md
		where md.id = $2 and md.user_id is distinct from $1
			and ${OWNS("$1", "md.id")}
		on conflict (marketplace_deck_id, user_id)
		do update set recommended = excluded.recommended, body = excluded.body
		where marketplace_reviews.created_at > now() - ${EDIT_WINDOW}`,
		[userId, marketplaceDeckId, recommended, body]
	);
	if (rowCount === 1) return "saved";

	const existing = await pool.query(
		"select 1 from marketplace_reviews where user_id = $1 and marketplace_deck_id = $2",
		[userId, marketplaceDeckId]
	);
	return existing.rowCount === 1 ? "locked" : "refused";
}

// Takes the user's review of a deck down, and with it its votes and the
// author's response
const deleteReview = async (userId, marketplaceDeckId) => {
	const { rowCount } = await pool.query(
		"delete from marketplace_reviews where user_id = $1 and marketplace_deck_id = $2",
		[userId, marketplaceDeckId]
	);

	return rowCount === 1;
}

// A review as support is sent it with a report
const getReportedReview = async (marketplaceDeckId, reviewId) => {
	const { rows } = await pool.query(`
		select r.body, r.author_response "authorResponse", u.name author, md.name "deckName"
		from marketplace_reviews r
		join "user" u on u.id = r.user_id
		join marketplace_decks md on md.id = r.marketplace_deck_id
		where r.id = $2 and r.marketplace_deck_id = $1`,
		[marketplaceDeckId, reviewId]
	);

	return rows[0];
}

// Moderation: an admin takes anyone's review down, votes and response with
// it, or only the author's response to it. The callers check for the admin.
const removeReview = async (marketplaceDeckId, reviewId) => {
	const { rows } = await pool.query(`
		delete from marketplace_reviews r
		using "user" u, marketplace_decks md
		where r.id = $2 and r.marketplace_deck_id = $1 and u.id = r.user_id and md.id = r.marketplace_deck_id
		returning u.email, r.body text, md.name "deckName"`,
		[marketplaceDeckId, reviewId]
	);

	return rows[0];
}

const removeReviewResponse = async (marketplaceDeckId, reviewId) => {
	const { rows } = await pool.query(`
		with removed as (
			select r.id, r.author_response, md.name, u.email
			from marketplace_reviews r
			join marketplace_decks md on md.id = r.marketplace_deck_id
			left join "user" u on u.id = md.user_id
			where r.id = $2 and r.marketplace_deck_id = $1 and r.author_response is not null
			for update of r
		)
		update marketplace_reviews r set author_response = null, author_response_at = null
		from removed where r.id = removed.id
		returning removed.email, removed.author_response text, removed.name "deckName"`,
		[marketplaceDeckId, reviewId]
	);

	return rows[0];
}

// The user's helpful (1) / not helpful (-1) vote on someone else's review of
// the deck; 0 takes it back. Not the deck's author's to cast: one vote would
// be enough to push a critical review down.
const setReviewVote = async (userId, marketplaceDeckId, reviewId, value) => {
	if (value === 0) {
		await pool.query(
			"delete from marketplace_review_votes where review_id = $1 and user_id = $2",
			[reviewId, userId]
		);
		return true;
	}
	const { rowCount } = await pool.query(`
		insert into marketplace_review_votes(review_id, user_id, value)
		select r.id, $1, $4
		from marketplace_reviews r
		where r.id = $3 and r.marketplace_deck_id = $2 and r.user_id <> $1
			and not exists (select 1 from marketplace_decks md where md.id = r.marketplace_deck_id and md.user_id = $1)
		on conflict (review_id, user_id) do update set value = excluded.value`,
		[userId, marketplaceDeckId, reviewId, value]
	);

	return rowCount === 1;
}

// The deck author's reply to a review of their deck; null removes it
const setReviewResponse = async (userId, marketplaceDeckId, reviewId, response) => {
	const { rowCount } = await pool.query(`
		update marketplace_reviews r
		set author_response = $4, author_response_at = case when $4::text is null then null else now() end
		from marketplace_decks md
		where r.id = $3 and r.marketplace_deck_id = $2 and md.id = r.marketplace_deck_id and md.user_id = $1`,
		[userId, marketplaceDeckId, reviewId, response]
	);

	return rowCount === 1;
}

export { themes, REVIEW_COUNTS, findDeckBySlug, requestChanges, getChangeRequest, getPendingChangeRequests, getChangeRequestForReview, getChangeRequestImage, approveChangeRequest, rejectChangeRequest, getDeckCards, getDeckForChanges, getAuthorDecks, getAuthorSales, rememberSalesRange, getReviews, saveReview, deleteReview, getReportedReview, removeReview, removeReviewResponse, setReviewVote, setReviewResponse, getUploadRequestForDeck, createUploadRequest, getPendingUploadRequests, getUploadRequestWithCards, getUploadRequestImage, getDeckPreviewCards, getDeckContents, getDeckImage, approveUploadRequest, rejectUploadRequest, FOR_SALE, OWNS, getOwnership, getListingForDeck, setOnSale, setTakenDown, markRemoved, getDeckInstances, getUnrefunded, getDeckForSale, getRecentPurchase, createDeckInstance, restoreAuthorDeck, recordPaidPurchase, getInstanceListing, updateInstanceCardStudyState, markInstanceArticleRead, createInstanceReviewLog }
