import { describe, it, expect, vi, beforeEach } from "vitest"
import { settingActions } from "./deck-settings.js"

// What the settings' forms send, read and stored, or refused
const save = vi.fn(async () => true);
const overwrite = vi.fn(async () => true);
const actions = settingActions(save, overwrite);
const send = (name, fields) => {
	const body = new FormData();
	for (const [key, value] of Object.entries(fields)) body.set(key, value);
	return actions[name]({ request: new Request("http://x", { method: "POST", body }) });
}
const saved = () => save.mock.calls.map(([, ...args]) => args);

describe("a settings form", () => {
	beforeEach(() => { for (const fn of [save, overwrite]) fn.mockReset().mockResolvedValue(true) });

	it("stores its value", async () => {
		expect(await send("reviewsInOrder", { value: "in-order" })).toEqual({ setting: "reviewsInOrder" });
		await send("inOrder", { value: "mixed" });
		await send("retention", { retention: "92.5" });
		await send("puzzleLadder", { ladder: " 3, 10 30 " });
		expect(saved()).toEqual([["reviewsInOrder", true], ["inOrder", false], ["retention", 0.925], ["puzzleLadder", [3, 10, 30]]]);
		expect(overwrite).not.toHaveBeenCalled();
	});

	it("of Overwrite writes the settings ticked, and refuses none or what is no setting", async () => {
		const press = names => {
			const body = new FormData();
			for (const name of names) body.append("setting", name);
			return actions.overwrite({ request: new Request("http://x", { method: "POST", body }) });
		};
		expect(await press(["retention", "inOrder", "retention"])).toEqual({ setting: "overwrite", overwritten: true });
		expect(overwrite.mock.calls.map(([, names]) => names)).toEqual([["retention", "inOrder"]]);
		for (const names of [[], ["toString"], ["retention", "name"]]) expect((await press(names)).status).toBe(400);
		expect(overwrite).toHaveBeenCalledTimes(1);
		overwrite.mockResolvedValue(false);
		expect((await press(["retention"])).status).toBe(403);
	});

	it("refuses what is no value of the setting", async () => {
		const refused = [
			["reviewsInOrder", {}], ["inOrder", { value: "toString" }],
			...["", "100", "0", "92.55"].map(retention => ["retention", { retention }]),
			...["", "7, x", "0", "2.5", "4000", Array(13).fill(1).join(",")].map(ladder => ["puzzleLadder", { ladder }])
		];
		for (const [name, fields] of refused) {
			const result = await send(name, fields);
			expect(result.status).toBe(400);
			expect(result.data.setting).toBe(name);
		}
		expect(save).not.toHaveBeenCalled();
	});

	it("says so when the deck isn't the user's to set", async () => {
		save.mockResolvedValue(false);
		expect((await send("puzzleLadder", { ladder: "3" })).status).toBe(403);
	});
});
