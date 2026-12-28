import { describe, it, expect } from "vitest"
import { crossesDay, isDueAt, isDueSoonAt, availableAt } from "./rollover.js"

// local times, so the 4am boundary is where the machine's clock puts it
const at = (day, hour, minute = 0) => new Date(2026, 10, day, hour, minute).getTime();
const card = (reviewed, due) => ({ last_review: new Date(reviewed).toISOString(), due: new Date(due).toISOString() });

describe("a learning step", () => {
	it("keeps its exact time, and learn-ahead reaches for it", () => {
		const step = card(at(16, 20), at(16, 20, 10));
		expect(crossesDay(step)).toBe(false);
		expect(availableAt(step, 4)).toBe(at(16, 20, 10));
		expect(isDueAt(step, at(16, 20, 5), 4)).toBe(false);
		expect(isDueSoonAt(step, at(16, 20, 5))).toBe(true);
	});

	it("does so past the next rollover too", () => {
		const step = card(at(17, 3, 55), at(17, 4, 5));
		expect(crossesDay(step)).toBe(false);
		expect(availableAt(step, 4)).toBe(at(17, 4, 5));
		expect(isDueAt(step, at(17, 4, 4), 4)).toBe(false);
		expect(isDueAt(step, at(17, 4, 5), 4)).toBe(true);
		expect(isDueSoonAt(step, at(17, 3, 56))).toBe(true);
	});
});

describe("an interval of a day or more", () => {
	it("is a day card, waiting from the start of its day", () => {
		const review = card(at(16, 22), at(17, 22));
		expect(crossesDay(review)).toBe(true);
		expect(availableAt(review, 4)).toBe(at(17, 4));
		expect(isDueAt(review, at(17, 3, 59), 4)).toBe(false);
		expect(isDueAt(review, at(17, 4), 4)).toBe(true);
		// the user's hour
		expect(availableAt(review, 13)).toBe(at(17, 13));
	});
});
