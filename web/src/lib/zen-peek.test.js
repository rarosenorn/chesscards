import { describe, it, expect, beforeEach, vi } from "vitest"
import { zen, zenHidden, zenFloating, zenOutOfFlow, peekAt, setZen, restoreZen, holdBars } from "./zen-state.svelte.js"

describe("the bars in zen mode", () => {
	beforeEach(() => {
		const kept = new Map();
		vi.stubGlobal("localStorage", { getItem: key => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, String(value)) } });
		Object.assign(zen, { on: true, studying: true, peeking: false, choosing: false, holding: false, floating: false });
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

	it("come back in the flow on a page at its top, and float over a page scrolled down, the card staying put", () => {
		peekAt(10);
		expect([zenHidden(), zenFloating(), zenOutOfFlow()]).toEqual([false, false, false]);
		peekAt(300);
		scrollTo(400);
		peekAt(10);
		expect([zenHidden(), zenFloating(), zenOutOfFlow()]).toEqual([false, true, true]);
		peekAt(100);
		expect(zenFloating()).toBe(true);
		peekAt(300);
		expect([zenHidden(), zenFloating(), zenOutOfFlow()]).toEqual([true, false, true]);
	});

	it("float through a whole peek, scrolled back to the top meanwhile too, and the next peek at the top is in the flow", () => {
		scrollTo(400);
		peekAt(10);
		scrollTo(0);
		peekAt(5);
		expect(zenFloating()).toBe(true);
		peekAt(300);
		peekAt(10);
		expect(zenFloating()).toBe(false);
	});

	it("float on while a deck chosen in them is held", () => {
		vi.useFakeTimers();
		setZen(true);
		scrollTo(400);
		peekAt(10);
		zen.choosing = true;
		peekAt(400);
		holdBars();
		zen.choosing = false;
		restoreZen();
		scrollTo(0);
		expect(zenFloating()).toBe(true);
		vi.advanceTimersByTime(1000);
		expect([zenHidden(), zenFloating()]).toEqual([true, false]);
		vi.useRealTimers();
	});

	it("nothing peeks outside zen mode", () => {
		zen.on = false;
		peekAt(10);
		expect(zen.peeking).toBe(false);
	});
});
