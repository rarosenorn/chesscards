import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"

const sql = name => readFileSync(`migrations/${name}`, "utf8");

// Shipping migrates before the app is swapped, and a rollback keeps the new
// schema: the app still running must find a board for every user, so no
// migration moves users to pieces only the new app has.
describe("migrations the running app survives", () => {
	it("Merida alt becomes the default for new users, leaving users' pieces as they are", () => {
		expect(sql("0002-merida-alt-default-pieces.sql")).not.toMatch(/\bupdate\b/i);
	})
})
