import { describe, expect, it, vi } from "vitest"
import { pool } from "./pool.js"

describe("pool", () => {
	it("survives an idle connection being cut, as when Postgres restarts", () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		expect(() => pool.emit("error", new Error("terminating connection due to administrator command"))).not.toThrow();
		expect(log).toHaveBeenCalled();
		log.mockRestore();
	});
});
