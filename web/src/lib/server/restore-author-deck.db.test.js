// @vitest-environment node
// The author's Get of their own marketplace deck once its deck is deleted,
// against a real database: a scratch one built from sql/init.sql for this
// file and dropped after it. Skipped when Postgres can't be reached.
import "dotenv/config"
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest"
import { readFileSync } from "node:fs"
import pg from "pg"
import { migrate } from "../../../scripts/migrate.js"

const NAME = `cc_test_restore_author_deck_${process.pid}`;
const server = new pg.Client({ database: "postgres" });
const reachable = await server.connect().then(() => true, () => false);

const A = "00000000-0000-4000-8000-00000000000a";
const OTHER = "00000000-0000-4000-8000-00000000000c";
const MP = "00000000-0000-4000-8000-0000000000a1";
const SUB = "00000000-0000-4000-8000-0000000000b1";
const INNER = "00000000-0000-4000-8000-0000000000b2";
const TAKEN = "00000000-0000-4000-8000-0000000000d1";

let m, pool;

describe.skipIf(!reachable)("the author's own deck back from the marketplace", () => {
	beforeAll(async () => {
		await server.query(`drop database if exists ${NAME}`);
		await server.query(`create database ${NAME}`);
		const setup = new pg.Client({ database: NAME });
		await setup.connect();
		await setup.query(readFileSync(new URL("../../../../sql/init.sql", import.meta.url), "utf8"));
		await migrate(setup);
		await setup.end();
		process.env.PGDATABASE = NAME;
		m = await import("./marketplace.js");
		({ pool } = await import("./pool.js"));
	});

	afterAll(async () => {
		await pool?.end();
		await server.query(`drop database if exists ${NAME}`);
		await server.end();
	});

	beforeEach(async () => {
		await pool.query(`truncate "user", marketplace_decks, decks cascade`);
		await pool.query(`insert into "user"(id, name, email, "emailVerified") values ($1, 'Author', 'a@x', true), ($2, 'Other', 'c@x', true)`, [A, OTHER]);
		await pool.query(`
			insert into marketplace_decks(id, user_id, name, slug, description, price, theme, image, image_type, in_order, reviews_in_order, puzzle_ladder)
			values ($1, $2, 'Alpha Deck', 'alpha-deck', '[{"type":"text"}]', 10, 'openings', '\\x01', 'image/png', false, true, '{3,9}')`, [MP, A]);
		await pool.query(`
			insert into marketplace_subdecks(id, marketplace_deck_id, parent_id, name, position, in_order, puzzle_ladder) values
				($1, $3, null, 'Sub', 1, true, null), ($2, $3, $1, 'Inner', 1, false, '{5}')`, [SUB, INNER, MP]);
		await pool.query(`
			insert into marketplace_cards(marketplace_deck_id, subdeck_id, position, front, back, card_type) values
				($1, null, 1, '["top"]', '["a"]', 'basic'),
				($1, $2, 1, '["sub"]', null, 'article'),
				($1, $3, 1, '["inner"]', '["b"]', 'basic')`, [MP, SUB, INNER]);
		// a deck of the author's already at the top of their list
		await pool.query(`insert into decks(user_id, name, position) values ($1, 'Mine', 4)`, [A]);
	});

	const tree = async userId => (await pool.query(`
		select d.name, p.name parent, d.position, d.in_order "inOrder", d.reviews_in_order "reviewsInOrder", d.puzzle_ladder "ladder", d.desired_retention retention,
			d.description, d.theme, d.image_type "imageType",
			(select array_agg(c.front->>0 || ':' || c.card_type || ':' || coalesce(c.reps::text, '-') order by c.position) from cards c where c.deck_id = d.id) cards
		from decks d left join decks p on p.id = d.parent_id
		where d.user_id = $1 order by d.name`, [userId])).rows;

	it("is a deck of their own again, as on the marketplace, at the end of their list, with no progress; the marketplace deck is published from it", async () => {
		const id = await m.restoreAuthorDeck(A, MP);
		expect(id).toBeTruthy();
		expect(await tree(A)).toEqual([
			{ name: "Alpha Deck", parent: null, position: 5, inOrder: false, reviewsInOrder: true, ladder: [3, 9], retention: 0.925,
				description: [{ type: "text" }], theme: "openings", imageType: "image/png", cards: ["top:basic:0"] },
			{ name: "Inner", parent: "Sub", position: 1, inOrder: false, reviewsInOrder: true, ladder: [5], retention: 0.925,
				description: null, theme: null, imageType: null, cards: ["inner:basic:0"] },
			{ name: "Mine", parent: null, position: 4, inOrder: true, reviewsInOrder: false, ladder: null, retention: null,
				description: null, theme: null, imageType: null, cards: null },
			{ name: "Sub", parent: "Alpha Deck", position: 1, inOrder: true, reviewsInOrder: true, ladder: [3, 9], retention: 0.925,
				description: null, theme: null, imageType: null, cards: ["sub:article:-"] }
		]);
		expect((await pool.query("select deck_id from marketplace_decks where id = $1", [MP])).rows[0].deck_id).toBe(id);
		expect((await pool.query("select count(*)::int n from purchases")).rows[0].n).toBe(0);
		expect(await m.getOwnership(A, MP)).toEqual({ owned: true, inLibrary: true });
	});

	it("only the author's, and only while the deck it was published from is gone", async () => {
		expect(await m.restoreAuthorDeck(OTHER, MP)).toBe(null);
		expect(await m.restoreAuthorDeck(A, MP)).toBeTruthy();
		expect(await m.restoreAuthorDeck(A, MP)).toBe(null);
		expect((await tree(A)).filter(deck => deck.name === "Alpha Deck")).toHaveLength(1);
		expect(await tree(OTHER)).toEqual([]);
	});

	it("two Gets at once (a double click, two tabs) make one deck", async () => {
		// two connections open first, so neither Get waits for one
		await Promise.all([pool.query("select pg_sleep(0.05)"), pool.query("select pg_sleep(0.05)")]);
		const ids = await Promise.all([m.restoreAuthorDeck(A, MP), m.restoreAuthorDeck(A, MP)]);
		expect(ids.filter(Boolean)).toHaveLength(1);
		expect((await tree(A)).filter(deck => deck.name === "Alpha Deck")).toHaveLength(1);
	});

	it("comes after a marketplace deck taken at the top of the list", async () => {
		await pool.query(`
			insert into marketplace_decks(id, user_id, name, slug, description, price, theme, image, image_type)
			values ($1, $2, 'Beta Deck', 'beta-deck', '[]', 0, 'openings', '\\x00', 'image/png')`, [TAKEN, OTHER]);
		await pool.query(`insert into marketplace_deck_instances(user_id, marketplace_deck_id, position) values ($1, $2, 9)`, [A, TAKEN]);
		await m.restoreAuthorDeck(A, MP);
		expect((await tree(A)).find(deck => deck.name === "Alpha Deck").position).toBe(10);
	});
});
