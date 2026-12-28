// @vitest-environment node
// Decks unlocked ahead of their turn, on the user's own and on a copy taken,
// against a real database: a scratch one built from sql/init.sql for this
// file and dropped after it. Skipped when Postgres can't be reached.
import "dotenv/config"
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest"
import { readFileSync } from "node:fs"
import pg from "pg"
import { createEmptyCard } from "ts-fsrs"
import { migrate } from "../../../scripts/migrate.js"

const NAME = `cc_test_unlock_deck_${process.pid}`;
const server = new pg.Client({ database: "postgres" });
const reachable = await server.connect().then(() => true, () => false);

const A = "00000000-0000-4000-8000-00000000000a";
const OTHER = "00000000-0000-4000-8000-00000000000c";
const MP = "00000000-0000-4000-8000-0000000000a1";
const SUB = "00000000-0000-4000-8000-0000000000b1";
const INNER = "00000000-0000-4000-8000-0000000000b2";
const TAKEN = "00000000-0000-4000-8000-0000000000d1";
const OTHERS = "00000000-0000-4000-8000-0000000000d2";
const MINE = "00000000-0000-4000-8000-0000000000e1";
const CHILD = "00000000-0000-4000-8000-0000000000e2";

let m, pool;

describe.skipIf(!reachable)("a deck unlocked ahead of its turn", () => {
	beforeAll(async () => {
		await server.query(`drop database if exists ${NAME}`);
		await server.query(`create database ${NAME}`);
		const setup = new pg.Client({ database: NAME });
		await setup.connect();
		await setup.query(readFileSync(new URL("../../../../sql/init.sql", import.meta.url), "utf8"));
		await migrate(setup);
		await setup.end();
		process.env.PGDATABASE = NAME;
		m = await import("./decks.js");
		({ pool } = await import("./pool.js"));
	});

	afterAll(async () => {
		await pool?.end();
		await server.query(`drop database if exists ${NAME}`);
		await server.end();
	});

	beforeEach(async () => {
		await pool.query(`truncate "user", marketplace_decks, decks cascade`);
		await pool.query(`insert into "user"(id, name, email, "emailVerified") values ($1, 'A', 'a@x', true), ($2, 'Other', 'c@x', true)`, [A, OTHER]);
		await pool.query(`
			insert into marketplace_decks(id, user_id, name, slug, description, price, theme, image, image_type)
			values ($1, $2, 'Alpha', 'alpha', '[]', 0, 'openings', '\\x01', 'image/png')`, [MP, OTHER]);
		await pool.query(`
			insert into marketplace_subdecks(id, marketplace_deck_id, parent_id, name, position) values
				($1, $3, null, 'Sub', 1), ($2, $3, $1, 'Inner', 1)`, [SUB, INNER, MP]);
		await pool.query("insert into marketplace_deck_instances(id, user_id, marketplace_deck_id) values ($1, $2, $5), ($3, $4, $5)", [TAKEN, A, OTHERS, OTHER, MP]);
		await pool.query("insert into decks(id, user_id, parent_id, name) values ($1, $3, null, 'Mine'), ($2, $3, $1, 'Child')", [MINE, CHILD, A]);
	});

	const unlocked = async user => (await m.getLibrary(user)).filter(entry => entry.unlocked).map(entry => entry.id).sort();
	const fresh = () => Object.values(createEmptyCard());

	it("is kept on the deck, or on the studier's copy, and is no one else's", async () => {
		expect(await unlocked(A)).toEqual([]);
		for (const id of [CHILD, SUB, SUB, TAKEN]) expect(await m.unlock(A, id)).toBe(true);
		expect(await unlocked(A)).toEqual([SUB, TAKEN, CHILD].sort());
		expect(await unlocked(OTHER)).toEqual([]);
		expect(await m.unlock(OTHER, CHILD)).toBe(false);
		expect(await m.unlock(OTHER, TAKEN)).toBe(false);
	});

	it("is locked again by a reset of it or of a deck around it", async () => {
		for (const id of [CHILD, SUB, INNER]) await m.unlock(A, id);
		await m.reset(A, INNER, fresh());
		expect(await unlocked(A)).toEqual([SUB, CHILD].sort());
		await m.reset(A, TAKEN, fresh());
		expect(await unlocked(A)).toEqual([CHILD]);
		await m.reset(A, MINE, fresh());
		expect(await unlocked(A)).toEqual([]);
	});

	it("a tactic solved and missed later still counts, in the list and in study, until the deck is reset", async () => {
		const { rows: [{ id: own }] } = await pool.query(
			"insert into cards(deck_id, position, front, card_type, due) values ($1, 1, '[]', 'tactic', now()) returning id", [CHILD]);
		await pool.query("insert into marketplace_cards(marketplace_deck_id, subdeck_id, position, front, card_type) values ($1, $2, 1, '[]', 'tactic')", [MP, SUB]);
		const { rows: [{ id: taken }] } = await pool.query(`
			insert into marketplace_card_instances(marketplace_deck_instance_id, marketplace_card_id, card_type, due)
			select $1, id, 'tactic', now() from marketplace_cards returning id`, [TAKEN]);
		const market = await import("./marketplace.js");
		const answer = (id, fields) => ({ id, due: new Date(), last_review: new Date(), finished_at: null, ...fields });
		const solved = async () => [(await m.getDeck(A, MINE)).cards[0].solved, (await m.getDeck(A, TAKEN)).cards[0].solved];
		for (const [save, id] of [[m.updateCardStudyState, own], [market.updateInstanceCardStudyState, taken]]) {
			expect(await save(A, answer(id, { reps: 1, solved: true }))).toBe(true);
			// a page open since before the card kept it does not say
			expect(await save(A, answer(id, { reps: 0 }))).toBe(true);
			// one open since before it was solved says it is not
			expect(await save(A, answer(id, { reps: 0, solved: false }))).toBe(true);
		}
		expect(await solved()).toEqual([true, true]);
		await m.reset(A, MINE, Object.values(createEmptyCard()));
		await m.reset(A, TAKEN, Object.values(createEmptyCard()));
		expect(await solved()).toEqual([false, false]);
	});
});
