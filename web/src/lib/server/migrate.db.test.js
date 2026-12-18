// @vitest-environment node
import "dotenv/config"
import { describe, it, expect, beforeAll, afterAll } from "vitest"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import pg from "pg"
import { migrate } from "../../../scripts/migrate.js"

const NAME = `cc_test_migrate_${process.pid}`;
const server = new pg.Client({ database: "postgres" });
const reachable = await server.connect().then(() => true, () => false);

const folder = files => {
	const path = mkdtempSync(join(tmpdir(), "migrations-"));
	for (const [name, sql] of Object.entries(files)) writeFileSync(join(path, name), sql);
	return pathToFileURL(path + "/");
}

let client;

describe.skipIf(!reachable)("database migrations", () => {
	beforeAll(async () => {
		await server.query(`drop database if exists ${NAME}`);
		await server.query(`create database ${NAME}`);
		client = new pg.Client({ database: NAME });
		await client.connect();
	});
	afterAll(async () => {
		await client?.end();
		await server.query(`drop database if exists ${NAME}`);
		await server.end();
	});

	it("applies the new ones in order, once", async () => {
		const dir = folder({
			"0002-fill.sql": "insert into things values (1);",
			"0001-things.sql": "create table things (id int);",
			"notes.md": "not a migration"
		});
		const applied = [];
		await migrate(client, { dir, log: line => applied.push(line) });
		await migrate(client, { dir, log: line => applied.push(line) });
		expect(applied).toEqual(["applied 0001-things.sql", "applied 0002-fill.sql"]);
		expect((await client.query("select count(*)::int n from things")).rows[0].n).toBe(1);
	});

	it("leaves nothing of a migration that fails, and stops there", async () => {
		const dir = folder({
			"0003-half.sql": "insert into things values (2); insert into nowhere values (1);",
			"0004-after.sql": "insert into things values (3);"
		});
		await expect(migrate(client, { dir })).rejects.toThrow(/0003-half\.sql: relation "nowhere" does not exist/);
		expect((await client.query("select array_agg(id order by id) ids from things")).rows[0].ids).toEqual([1]);
		expect((await client.query("select count(*)::int n from schema_migrations where name >= '0003'")).rows[0].n).toBe(0);
	});

	it("runs one marked no transaction outside a transaction, as concurrent index builds need", async () => {
		const dir = folder({ "0005-index.sql": "-- no transaction\ncreate index concurrently things_id on things (id);" });
		await migrate(client, { dir });
		expect((await client.query("select count(*)::int n from pg_indexes where indexname = 'things_id'")).rows[0].n).toBe(1);
	});
});
