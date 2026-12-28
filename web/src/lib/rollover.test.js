import { describe, it, expect, afterEach } from "vitest"
import { crossesDay, isDueAt, isDueSoonAt, availableAt, dayStart, dayEnd } from "./rollover.js"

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

describe("a day the clocks change", () => {
	const zone = process.env.TZ;
	afterEach(() => { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; });

	it("starts at the user's hour, though it is not 24 hours long", () => {
		process.env.TZ = "Europe/Copenhagen";
		for (const [month, day, hours] of [[2, 28, 23], [9, 31, 25]]) {
			const midnight = new Date(2027, month, day).getTime(), noon = new Date(2027, month, day, 12).getTime();
			expect((dayEnd(noon, 0) - midnight) / 36e5).toBe(hours);
			expect(dayStart(noon, 0)).toBe(midnight);
			expect(availableAt(card(noon - 5 * 864e5, noon), 0)).toBe(midnight);
		}
	});

	it("moves an hour the clocks skip on that day only", () => {
		process.env.TZ = "Europe/Copenhagen";
		const march = (day, hour) => new Date(2027, 2, day, hour).getTime();
		expect(dayEnd(march(27, 12), 2)).toBe(march(28, 3));
		expect(dayStart(march(28, 1), 2)).toBe(march(27, 2));
		expect(dayEnd(march(28, 12), 2)).toBe(march(29, 2));
	});
});
