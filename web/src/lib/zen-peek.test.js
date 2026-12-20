import { describe, it, expect, beforeEach, vi } from "vitest"
import { zen, zenHidden, peekAt, setZen, restoreZen, holdBars } from "./zen-state.svelte.js"

describe("the bars in zen mode", () => {
	beforeEach(() => {
		const kept = new Map();
		vi.stubGlobal("localStorage", { getItem: key => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, String(value)) } });
		Object.assign(zen, { on: true, studying: true, peeking: false, choosing: false, holding: false });
		scrollTo(0);
	});

	const scrollTo = y => Object.defineProperty(window, "scrollY", { value: y, configurable: true });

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

	it("stay 1 second after a deck is chosen, then go if the pointer has left the top", () => {
		vi.useFakeTimers();
		setZen(true);
		peekAt(10);
		zen.choosing = true;
		peekAt(400);
		holdBars();
		zen.choosing = false;
		restoreZen();
		expect(zenHidden()).toBe(false);
		vi.advanceTimersByTime(999);
		expect(zenHidden()).toBe(false);
		vi.advanceTimersByTime(1);
		expect(zenHidden()).toBe(true);
		vi.useRealTimers();
	});

	it("stay on after the 1 second while the pointer is still at the top", () => {
		vi.useFakeTimers();
		setZen(true);
		peekAt(10);
		zen.choosing = true;
		peekAt(120);
		holdBars();
		zen.choosing = false;
		restoreZen();
		vi.advanceTimersByTime(1000);
		expect(zenHidden()).toBe(false);
		peekAt(300);
		expect(zenHidden()).toBe(true);
		vi.useRealTimers();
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

	it("come back from the page's top 30px and go 150px below it, wherever the page is scrolled", () => {
		scrollTo(400);
		peekAt(0);
		expect(zenHidden()).toBe(true);
		scrollTo(25);
		peekAt(6);
		expect(zenHidden()).toBe(true);
		peekAt(5);
		expect(zenHidden()).toBe(false);
		peekAt(125);
		expect(zenHidden()).toBe(false);
		peekAt(126);
		expect(zenHidden()).toBe(true);
	});

	it("nothing peeks outside zen mode", () => {
		zen.on = false;
		peekAt(10);
		expect(zen.peeking).toBe(false);
	});
});
