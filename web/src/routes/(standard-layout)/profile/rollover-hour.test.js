import { describe, it, expect, vi, beforeEach } from "vitest"

const query = vi.hoisted(() => vi.fn(async () => ({ rows: [], rowCount: 1 })));
vi.mock("$lib/server/pool.js", () => ({ pool: { query } }));

const { actions } = await import("./+page.server.js");

const save = hour => {
	const data = new FormData();
	data.set("rollover-hour", hour);
	return actions.rollover({ request: { formData: async () => data }, locals: { userId: "u" } });
};

describe("the hour a new day starts at", () => {
	beforeEach(() => query.mockClear());

	it("is any whole hour past midnight, for those who sleep in the day too", async () => {
		for (const hour of ["0", "4", "13", "23"]) {
			expect(await save(hour)).toEqual({ saved: "rollover" });
			expect(query.mock.lastCall[1]).toEqual([Number(hour), "u"]);
		}
	});

	it("is refused when it is anything else, an empty field too", async () => {
		for (const hour of ["", " ", "24", "-1", "4.5", "1e1", "abc"]) expect((await save(hour)).status).toBe(400);
		expect(query).not.toHaveBeenCalled();
	});
});
