import { existsSync } from "node:fs"
import { pool } from "$lib/server/pool.js"

const DRAIN_FILE = "/tmp/drain";

export const GET = async () => {
	if (existsSync(DRAIN_FILE)) return new Response("draining", { status: 503 });
	try {
		await pool.query("select 1");
		return new Response("ok");
	} catch {
		return new Response("database unreachable", { status: 503 });
	}
}
