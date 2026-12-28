import { describe, it, expect, vi, beforeEach } from "vitest"
import { settingActions } from "./deck-settings.js"

// What the settings' forms send, read and stored, or refused
const save = vi.fn(async () => true);
const actions = settingActions(save);
const send = (name, fields) => {
	const body = new FormData();
	for (const [key, value] of Object.entries(fields)) body.set(key, value);
	return actions[name]({ request: new Request("http://x", { method: "POST", body }) });
}
const saved = () => save.mock.calls.map(([, ...args]) => args);

describe("a settings form", () => {
	beforeEach(() => save.mockReset().mockResolvedValue(true));

	it("stores its value, and in the decks below when sent by the Overwrite button", async () => {
		expect(await send("reviewsInOrder", { value: "in-order" })).toEqual({ setting: "reviewsInOrder", overwritten: false });
		expect(await send("inOrder", { value: "mixed", overwrite: "yes" })).toEqual({ setting: "inOrder", overwritten: true });
		await send("retention", { retention: "92.5" });
		await send("tacticLadder", { ladder: " 3, 10 30 " });
		expect(saved()).toEqual([["reviewsInOrder", true, false], ["inOrder", false, true], ["retention", 0.925, false], ["tacticLadder", [3, 10, 30], false]]);
	});

	it("refuses what is no value of the setting", async () => {
		const refused = [
			["reviewsInOrder", {}], ["inOrder", { value: "toString" }],
			...["", "100", "0", "92.55"].map(retention => ["retention", { retention }]),
			...["", "7, x", "0", "2.5", "4000", Array(13).fill(1).join(",")].map(ladder => ["tacticLadder", { ladder }])
		];
		for (const [name, fields] of refused) {
			const result = await send(name, { ...fields, overwrite: "yes" });
			expect(result.status).toBe(400);
			expect(result.data.setting).toBe(name);
		}
		expect(save).not.toHaveBeenCalled();
	});

	it("says so when the deck isn't the user's to set", async () => {
		save.mockResolvedValue(false);
		expect((await send("tacticLadder", { ladder: "3" })).status).toBe(403);
	});
});
