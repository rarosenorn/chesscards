// @vitest-environment node
// scripts/import-deck.mjs against a scratch database built from sql/init.sql
// for this file and dropped after it. Skipped when Postgres can't be reached.
import "dotenv/config"
import { describe, it, expect, beforeAll, afterAll } from "vitest"
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs"
import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import pg from "pg"
import { migrate } from "../../../scripts/migrate.js"

const NAME = `cc_test_import_deck_${process.pid}`;
const server = new pg.Client({ database: "postgres" });
const reachable = await server.connect().then(() => true, () => false);
const script = fileURLToPath(new URL("../../../scripts/import-deck.mjs", import.meta.url));

let db, dir;

describe.skipIf(!reachable)("importing a deck", () => {
	beforeAll(async () => {
		await server.query(`drop database if exists ${NAME}`);
		await server.query(`create database ${NAME}`);
		db = new pg.Client({ database: NAME });
		await db.connect();
		await db.query(readFileSync(new URL("../../../../sql/init.sql", import.meta.url), "utf8"));
		await migrate(db);
		await db.query(`insert into "user"(id, name, email, "emailVerified") values (gen_random_uuid(), 'A', 'a@x', true)`);
		dir = mkdtempSync(join(tmpdir(), "import-deck-"));
	});

	afterAll(async () => {
		await db?.end();
		await server.query(`drop database if exists ${NAME}`);
		await server.end();
		if (dir) rmSync(dir, { recursive: true });
	});

	const importAs = async type => {
		const spec = join(dir, "deck.json");
		writeFileSync(spec, JSON.stringify({ user: "a@x", deck: "Deck", cards: [{ id: "one", type, front: "Question", back: "Answer" }] }));
		await promisify(execFile)(process.execPath, [script, spec, "--apply"], { env: { ...process.env, PGDATABASE: NAME } });
		return (await db.query("select card_type, state, solved, finished_at from cards")).rows;
	}

	it("a card that changes type starts over, solved and retired or not", async () => {
		await importAs("puzzle");
		await db.query("update cards set solved = true, finished_at = now(), last_review = now(), reps = 4");
		expect(await importAs("puzzle")).toMatchObject([{ card_type: "puzzle", solved: true }]);
		expect(await importAs("basic")).toEqual([{ card_type: "basic", state: 0, solved: false, finished_at: null }]);
	}, 30_000);
});
