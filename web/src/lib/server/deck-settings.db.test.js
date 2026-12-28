// @vitest-environment node
// Every deck's own settings: copied when it is made, written to the decks
// below on asking, and what each followed before the migration kept. Against
// a scratch database built from sql/init.sql for this file and dropped after
// it. Skipped when Postgres can't be reached.
import "dotenv/config"
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest"
import { readFileSync, readdirSync, copyFileSync, mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import pg from "pg"
import { migrate } from "../../../scripts/migrate.js"

const NAME = `cc_test_deck_settings_${process.pid}`;
const server = new pg.Client({ database: "postgres" });
const reachable = await server.connect().then(() => true, () => false);

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [A, OTHER, MP, SUB, INNER, TAKEN, OTHERS, TOP, MID, LOW, SOLO] = Array.from({ length: 11 }, (_, i) => id(i + 1));

const people = db => db.query(`insert into "user"(id, name, email, "emailVerified", "desiredRetention") values ($1, 'A', 'a@x', true, 0.91), ($2, 'Other', 'c@x', true, 0.94)`, [A, OTHER]);
// the ladder's column was tactic_ladder until 0013
const market = async (db, ladder = "puzzle_ladder") => {
	await db.query(`
		insert into marketplace_decks(id, user_id, name, slug, description, price, theme, image, image_type, in_order, reviews_in_order, ${ladder})
		values ($1, $2, 'Alpha', 'alpha', '[]', 0, 'openings', '\\x01', 'image/png', true, true, '{3,9}')`, [MP, OTHER]);
	await db.query(`
		insert into marketplace_subdecks(id, marketplace_deck_id, parent_id, name, position, in_order, ${ladder}) values
			($1, $3, null, 'Sub', 1, false, null), ($2, $3, $1, 'Inner', 1, true, '{5}')`, [SUB, INNER, MP]);
}

let decks, marketplace, pool, before;

// deck id -> [review order, progression, retention, ladder], one line each
const settings = async userId => Object.fromEntries((await decks.getLibrary(userId)).map(deck => [deck.name,
	`${deck.reviews_in_order ? "in order" : "random"}, ${deck.in_order ? "progression" : "open"}, ${deck.retention}, ${deck.puzzle_ladder}`]));

describe.skipIf(!reachable)("the settings of each deck", () => {
	beforeAll(async () => {
		await server.query(`drop database if exists ${NAME}`);
		await server.query(`create database ${NAME}`);
		const setup = new pg.Client({ database: NAME });
		await setup.connect();
		await setup.query(readFileSync(new URL("../../../../sql/init.sql", import.meta.url), "utf8"));
		// up to the migration, then a library as decks followed each other
		const all = new URL("../../../migrations/", import.meta.url);
		const earlier = mkdtempSync(join(tmpdir(), "migrations-"));
		for (const file of readdirSync(all)) if (file < "0010") copyFileSync(new URL(file, all), join(earlier, file));
		await migrate(setup, { dir: pathToFileURL(earlier + "/") });
		await people(setup);
		await market(setup, "tactic_ladder");
		await setup.query(`
			insert into decks(id, user_id, parent_id, name, position, in_order, reviews_in_order, tactic_ladder, desired_retention) values
				($1, $5, null, 'Top', 1, false, true, '{7}', null), ($2, $5, $1, 'Mid', 1, true, false, null, 0.8),
				($3, $5, $2, 'Low', 1, true, false, null, null), ($4, $5, null, 'Solo', 2, true, false, null, null)`, [TOP, MID, LOW, SOLO, A]);
		await setup.query(`
			insert into marketplace_deck_instances(id, user_id, parent_id, marketplace_deck_id, retention_overrides, reviews_in_order) values
				($1, $2, $3, $4, jsonb_build_object($5::text, 0.85), null), ($6, $7, null, $4, '{}', false)`, [TAKEN, A, SOLO, MP, SUB, OTHERS, OTHER]);
		await migrate(setup);
		await setup.end();
		process.env.PGDATABASE = NAME;
		decks = await import("./decks.js");
		marketplace = await import("./marketplace.js");
		({ pool } = await import("./pool.js"));
		before = { a: await settings(A), other: await settings(OTHER) };
	});

	afterAll(async () => {
		await pool?.end();
		await server.query(`drop database if exists ${NAME}`);
		await server.end();
	});

	beforeEach(async () => {
		await pool.query(`truncate "user", marketplace_decks, decks cascade`);
		await people(pool);
		await market(pool);
	});

	it("after the migration are what it followed until then", () => {
		expect(before.a).toEqual({
			Top: "in order, open, 0.91, 7",
			Mid: "in order, progression, 0.8, 7",
			Low: "in order, progression, 0.8, 7",
			Solo: "random, progression, 0.91, 14,60,180",
			// inside Solo, whose review order counted
			Alpha: "random, progression, 0.91, 3,9",
			Sub: "random, open, 0.85, 3,9",
			Inner: "random, progression, 0.85, 5"
		});
		expect(before.other).toEqual({
			Alpha: "random, progression, 0.94, 3,9",
			Sub: "random, open, 0.94, 3,9",
			Inner: "random, progression, 0.94, 5"
		});
	});

	it("are copied from the user's at the top, from the deck it is made in elsewhere, and not followed after", async () => {
		await decks.saveUserSetting(A, "inOrder", false);
		const top = await decks.create(A, "Top");
		await decks.saveSetting(A, top.id, "reviewsInOrder", true);
		await decks.saveSetting(A, top.id, "puzzleLadder", [2, 4]);
		const sub = await decks.create(A, "Sub", top.id);
		expect(await settings(A)).toEqual({ Top: "in order, open, 0.91, 2,4", Sub: "in order, open, 0.91, 2,4" });

		await decks.saveUserSetting(A, "retention", 0.88);
		await decks.saveSetting(A, top.id, "reviewsInOrder", false);
		await decks.move(A, sub.id, null, 0);
		expect((await settings(A)).Sub).toBe("in order, open, 0.91, 2,4");
		expect(await decks.getUserSettings(A)).toEqual({ inOrder: false, reviewsInOrder: false, retention: 0.88, puzzleLadder: [14, 60, 180] });
	});

	it("on a marketplace deck taken are the author's, with the studier's retention at that moment", async () => {
		await marketplace.createDeckInstance(A, MP);
		await decks.saveUserSetting(A, "retention", 0.8);
		expect(await settings(A)).toEqual({
			Alpha: "in order, progression, 0.91, 3,9", Sub: "in order, open, 0.91, 3,9", Inner: "in order, progression, 0.91, 5"
		});
	});

	it("are written to the subdecks on asking, marketplace decks too, and to no deck beside", async () => {
		const top = await decks.create(A, "Top");
		await decks.create(A, "Child", top.id);
		await decks.create(A, "Beside");
		const taken = await marketplace.createDeckInstance(A, MP);
		await decks.move(A, taken, top.id);
		for (const [name, value] of [["reviewsInOrder", false], ["inOrder", false], ["retention", 0.7], ["puzzleLadder", [1]]]) await decks.saveSetting(A, top.id, name, value);
		expect(await decks.overwriteInside(OTHER, top.id, ["retention"])).toBe(false);
		// only the settings asked for
		await decks.overwriteInside(A, top.id, ["retention"]);
		expect((await settings(A)).Child).toBe("random, progression, 0.7, 14,60,180");
		await decks.overwriteInside(A, top.id, ["reviewsInOrder", "inOrder", "puzzleLadder"]);
		expect(await settings(A)).toEqual({
			Top: "random, open, 0.7, 1", Child: "random, open, 0.7, 1", Beside: "random, progression, 0.91, 14,60,180",
			Alpha: "random, open, 0.7, 1", Sub: "random, open, 0.7, 1", Inner: "random, open, 0.7, 1"
		});
		// from a deck inside the marketplace deck, only below it
		await decks.saveSetting(A, SUB, "reviewsInOrder", true);
		await decks.overwriteInside(A, SUB, ["reviewsInOrder"]);
		const after = await settings(A);
		expect([after.Alpha, after.Sub, after.Inner].map(line => line.split(",")[0])).toEqual(["random", "in order", "in order"]);
	});

	it("written to a marketplace deck's subdecks leave the deck itself on the author's", async () => {
		const taken = await marketplace.createDeckInstance(A, MP);
		await decks.overwriteInside(A, taken, ["inOrder", "reviewsInOrder", "puzzleLadder"]);
		const { rows: [kept] } = await pool.query(
			"select in_order_overrides a, review_order_overrides b, puzzle_ladder_overrides c from marketplace_deck_instances where id = $1", [taken]);
		for (const overrides of Object.values(kept)) expect(Object.keys(overrides).sort()).toEqual([SUB, INNER].sort());
	});

	it("from the user's Settings are written to every deck of theirs and no one else's", async () => {
		await decks.create(A, "Mine");
		await marketplace.createDeckInstance(A, MP);
		await decks.create(OTHER, "Theirs");
		await decks.saveUserSetting(A, "retention", 0.75);
		await decks.saveUserSetting(A, "puzzleLadder", [8]);
		await decks.saveUserSetting(A, "inOrder", false);
		await decks.overwriteEverywhere(A, ["retention", "puzzleLadder"]);
		expect(await settings(A)).toEqual({
			Mine: "random, progression, 0.75, 8", Alpha: "in order, progression, 0.75, 8",
			Sub: "in order, open, 0.75, 8", Inner: "in order, progression, 0.75, 8"
		});
		expect((await settings(OTHER)).Theirs).toBe("random, progression, 0.94, 14,60,180");
	});

	it("on a marketplace deck go back to the author's on asking, from the deck asked down, the retention staying", async () => {
		const authors = { Alpha: "in order, progression, 0.7, 3,9", Sub: "in order, open, 0.7, 3,9", Inner: "in order, progression, 0.7, 5" };
		const taken = await marketplace.createDeckInstance(A, MP);
		const mine = await decks.create(A, "Mine");
		const overwrite = async () => {
			for (const [name, value] of [["inOrder", false], ["reviewsInOrder", false], ["retention", 0.7], ["puzzleLadder", [1]]]) {
				await decks.saveUserSetting(A, name, value);
			}
			await decks.overwriteEverywhere(A, ["inOrder", "reviewsInOrder", "retention", "puzzleLadder"]);
		};
		await overwrite();
		expect(await decks.restoreAuthorSettings(OTHER, taken)).toBe(false);
		expect(await decks.restoreAuthorSettings(A, mine.id)).toBe(false);
		expect(await decks.restoreAuthorSettings(A, SUB)).toBe(true);
		expect(await settings(A)).toEqual({ ...authors, Alpha: "random, open, 0.7, 1", Mine: "random, open, 0.7, 1" });
		await overwrite();
		await decks.restoreAuthorSettings(A, taken);
		expect(await settings(A)).toEqual({ ...authors, Mine: "random, open, 0.7, 1" });
	});

	it("are refused on another's deck, and set on a marketplace deck are the studier's alone", async () => {
		const top = await decks.create(A, "Top");
		const taken = await marketplace.createDeckInstance(A, MP);
		expect(await decks.saveSetting(OTHER, top.id, "retention", 0.5)).toBe(false);
		await marketplace.createDeckInstance(OTHER, MP);
		expect(await decks.saveSetting(A, taken, "puzzleLadder", [10, 2, 30])).toBe(true);
		expect((await settings(A)).Alpha).toBe("in order, progression, 0.91, 10,2,30");
		expect((await settings(A)).Sub).toBe("in order, open, 0.91, 3,9");
		expect((await settings(OTHER)).Alpha).toBe("in order, progression, 0.94, 3,9");
		expect((await settings(A)).Top).toBe("random, progression, 0.91, 14,60,180");
	});
});
