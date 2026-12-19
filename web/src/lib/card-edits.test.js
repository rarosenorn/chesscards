import { describe, it, expect, beforeEach, vi } from "vitest"

// The edits as the browser keeps them, one module per browser tab
const kept = new Map();
vi.stubGlobal("localStorage", {
	getItem: key => kept.has(key) ? kept.get(key) : null,
	setItem: (key, value) => kept.set(key, String(value)),
	removeItem: key => kept.delete(key),
	clear: () => kept.clear(),
	key: i => [...kept.keys()][i] ?? null,
	get length() { return kept.size }
});

const doc = words => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] });
const card = id => ({ id, card_type: "basic" });
const keptUnder = (place, deckId) => [...kept.keys()].filter(key => key.startsWith(`chesscards:card-edits:${place}:${deckId}`));
const tab = async (place, deckId) => {
	vi.resetModules();
	return (await import("$lib/card-edits.svelte.js")).cardEdits(place, deckId);
}

describe("the browser's copy of the edits", () => {
	beforeEach(() => kept.clear());

	it("keeps another browser tab's edit of a card beside this tab's", async () => {
		const first = await tab("browse", "two-tabs");
		const second = await tab("browse", "two-tabs");
		first.start(card("x1"));
		second.start(card("x2"));
		first.changed("x1");
		const reloaded = await tab("browse", "two-tabs");
		expect(reloaded.get("x1")).not.toBe(null);
		expect(reloaded.get("x2")).not.toBe(null);
	});

	it("drops an entry that is not an edit, rather than open the editor on it", async () => {
		localStorage.setItem("chesscards:card-edits:browse:broken:x1", JSON.stringify({ cardType: "basic", front: "<p>not a doc</p>", back: null }));
		localStorage.setItem("chesscards:card-edits:browse:broken:x2", "{ not json");
		localStorage.setItem("chesscards:card-edits:browse:broken:x3", JSON.stringify({ cardType: "basic", front: doc("fine"), back: null }));
		const edits = await tab("browse", "broken");
		expect(edits.get("x1")).toBe(null);
		expect(edits.get("x2")).toBe(null);
		expect(edits.get("x3").session.frontDoc).toEqual(doc("fine"));
		expect(keptUnder("browse", "broken")).toEqual(["chesscards:card-edits:browse:broken:x3"]);
	});

	it("comes back after a reload with its type and its last place, and Save or Cancel clears it", async () => {
		const edits = await tab("browse", "reload");
		edits.start(card("x1"));
		edits.start(card("x2"));
		edits.get("x1").cardType = "tactic";
		edits.get("x1").session.frontDoc = doc("edited");
		edits.changed("x1");
		const reloaded = await tab("browse", "reload");
		expect(reloaded.last).toBe("x1");
		expect(reloaded.get("x1").cardType).toBe("tactic");
		expect(reloaded.get("x1").session.frontDoc).toEqual(doc("edited"));
		expect(reloaded.get("x2").session.frontDoc).toBe(null);
		reloaded.end(["x1", "x2"]);
		expect(keptUnder("browse", "reload")).toEqual([]);
	});
});
