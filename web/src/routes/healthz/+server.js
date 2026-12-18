import { pool } from "$lib/server/pool.js"

export const GET = async () => {
	try {
		await pool.query("select 1");
		return new Response("ok");
	} catch {
		return new Response("database unreachable", { status: 503 });
	}
}
