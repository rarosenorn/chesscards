import { describe, it, expect, beforeEach, vi } from "vitest"
import { zen, zenHidden, peekAt, setZen, restoreZen } from "./zen-state.svelte.js"

describe("the bars in zen mode", () => {
	beforeEach(() => {
		const kept = new Map();
		vi.stubGlobal("localStorage", { getItem: key => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, String(value)) } });
		Object.assign(zen, { on: true, studying: true, peeking: false, choosing: false });
	});

	it("come back at the top edge and go once the pointer is well clear of them", () => {
		expect(zenHidden()).toBe(true);
		peekAt(10);
		expect(zenHidden()).toBe(false);
		peekAt(100);
		expect(zenHidden()).toBe(false);
		peekAt(300);
		expect(zenHidden()).toBe(true);
	});

	it("stay while the deck switcher's menu is open, wherever the pointer goes, and go when it closes", () => {
		peekAt(10);
		zen.choosing = true;
		peekAt(600);
		expect(zenHidden()).toBe(false);
		zen.choosing = false;
		expect(zenHidden()).toBe(true);
	});

	it("the mode is kept in the browser: a study page starting up, after a reload too, takes it as last left", () => {
		setZen(true);
		Object.assign(zen, { on: false, peeking: true, choosing: true });
		restoreZen();
		expect([zen.on, zen.choosing, zen.peeking]).toEqual([true, false, false]);
		setZen(false);
		zen.on = true;
		restoreZen();
		expect(zen.on).toBe(false);
	});

	it("nothing peeks outside zen mode", () => {
		zen.on = false;
		peekAt(10);
		expect(zen.peeking).toBe(false);
	});
});
