// @vitest-environment node
// The Sales tab's query against a real database: a scratch one built from
// sql/init.sql for this file and dropped after it. Skipped when Postgres
// can't be reached.
import "dotenv/config"
import { describe, it, expect, beforeAll, afterAll } from "vitest"
import { readFileSync } from "node:fs"
import pg from "pg"
import { migrate } from "../../../scripts/migrate.js"

const NAME = `cc_test_author_sales_${process.pid}`;
const server = new pg.Client({ database: "postgres" });
const reachable = await server.connect().then(() => true, () => false);

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const ALPHA = "00000000-0000-4000-8000-0000000000a1";
const GAMMA = "00000000-0000-4000-8000-0000000000a2";
const OTHERS = "00000000-0000-4000-8000-0000000000a3";

let m, pool;

describe.skipIf(!reachable)("an author's sales by period and deck", () => {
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
		await pool.query(`insert into "user"(id, name, email, "emailVerified") values ($1, 'Author', 'a@x', true), ($2, 'Buyer', 'b@x', true)`, [A, B]);
		await pool.query(`
			insert into marketplace_decks(id, user_id, name, slug, description, price, theme, image, image_type) values
				($1, $4, 'Alpha', 'alpha', '[]', 10, 'openings', '\\x00', 'image/png'),
				($2, $4, 'Gamma', 'gamma', '[]', 5, 'openings', '\\x00', 'image/png'),
				($3, $5, 'Others', 'others', '[]', 5, 'openings', '\\x00', 'image/png')`, [ALPHA, GAMMA, OTHERS, A, B]);
		await pool.query("update marketplace_decks set listed_at = '2025-06-09T22:30:00-02:00' where id = $1", [ALPHA]);
		// user, deck, price, made, refunded
		const purchase = (user, deck, price, at, refunded = null) => pool.query(
			"insert into purchases(user_id, marketplace_deck_id, price_cents, created_at, refunded_at) values ($1, $2, $3, $4, $5)",
			[user, deck, price, at, refunded]);
		await purchase(B, ALPHA, 1000, "2025-06-10T10:00:00Z");
		await purchase(null, ALPHA, 1000, "2026-11-30T23:59:00Z", "2026-12-01T00:01:00Z");
		await purchase(B, GAMMA, 500, "2026-12-03T10:00:00Z");
		await purchase(A, ALPHA, 0, "2026-12-04T10:00:00Z");
		await purchase(A, OTHERS, 500, "2026-12-05T10:00:00Z");
	});

	afterAll(async () => {
		await pool?.end();
		await server.query(`drop database if exists ${NAME}`);
		await server.end();
	});

	const sales = async (...args) => (await m.getAuthorSales(A, ...args)).map(row => `${row.kind} ${row.deckName} ${row.at.toISOString().slice(0, 10)}`);
	const utc = text => new Date(`${text}T00:00:00Z`);

	it("a month: the sales made in it and the refunds made in it, latest first; not the author's own Get or others' decks", async () => {
		expect(await sales(utc("2026-12-01"), utc("2027-01-01"))).toEqual(["sale Gamma 2026-12-03", "refund Alpha 2026-12-01"]);
		expect(await sales(utc("2026-11-01"), utc("2026-12-01"))).toEqual(["sale Alpha 2026-11-30"]);
	});

	it("a year and all time", async () => {
		expect(await sales(utc("2025-01-01"), utc("2026-01-01"))).toEqual(["sale Alpha 2025-06-10"]);
		expect(await sales(null, null)).toEqual(["sale Gamma 2026-12-03", "refund Alpha 2026-12-01", "sale Alpha 2026-11-30", "sale Alpha 2025-06-10"]);
	});

	it("the day each deck went on the marketplace, in UTC; today for one just listed", async () => {
		const { decks } = await m.getAuthorDecks(A);
		expect(decks.map(deck => [deck.name, deck.listedDay])).toEqual([["Alpha", "2025-06-10"], ["Gamma", new Date().toISOString().slice(0, 10)]]);
	});

	it("one deck", async () => {
		expect(await sales(null, null, ALPHA)).toEqual(["refund Alpha 2026-12-01", "sale Alpha 2026-11-30", "sale Alpha 2025-06-10"]);
		expect(await sales(utc("2026-12-01"), utc("2027-01-01"), GAMMA)).toEqual(["sale Gamma 2026-12-03"]);
		expect(await sales(null, null, OTHERS)).toEqual([]);
	});

	it("the preset the Sales tab opens on: Month to date until one is picked, then that one, the author's only", async () => {
		const range = async id => (await pool.query('select "salesRange" from "user" where id = $1', [id])).rows[0].salesRange;
		expect(await range(A)).toBe("month-to-date");
		await m.rememberSalesRange(A, "year-to-date");
		expect([await range(A), await range(B)]).toEqual(["year-to-date", "month-to-date"]);
	});
});
