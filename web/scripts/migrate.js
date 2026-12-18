import { readdir, readFile } from "node:fs/promises"
import { pathToFileURL } from "node:url"
import pg from "pg"

const DIR = new URL("../migrations/", import.meta.url);
const LOCK = 7_227_274;

const migrate = async (client, { dir = DIR, log = () => {} } = {}) => {
	await client.query("select pg_advisory_lock($1)", [LOCK]);
	try {
		await client.query("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
		const { rows } = await client.query("select name from schema_migrations");
		const applied = new Set(rows.map(row => row.name));
		const files = (await readdir(dir)).filter(file => /^\d{4}-[\w-]+\.sql$/.test(file)).sort();
		for (const file of files.filter(file => !applied.has(file))) {
			const sql = await readFile(new URL(file, dir), "utf8");
			if (/^--\s*no transaction/i.test(sql)) {
				await client.query(sql);
				await client.query("insert into schema_migrations (name) values ($1)", [file]);
			} else {
				await client.query("begin");
				try {
					await client.query(sql);
					await client.query("insert into schema_migrations (name) values ($1)", [file]);
					await client.query("commit");
				} catch (err) {
					await client.query("rollback");
					throw new Error(`${file}: ${err.message}`, { cause: err });
				}
			}
			log(`applied ${file}`);
		}
	} finally {
		await client.query("select pg_advisory_unlock($1)", [LOCK]);
	}
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
	if (!process.env.PGHOST) await import("dotenv/config");
	const client = new pg.Client();
	await client.connect();
	try {
		await migrate(client, { log: console.log });
	} finally {
		await client.end();
	}
}

export { migrate }
