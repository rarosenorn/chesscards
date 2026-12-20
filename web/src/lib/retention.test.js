import { describe, it, expect } from "vitest"
import { retentionFromPercent, goodIntervals, shortWait } from "./retention.js"

describe("desired retention", () => {
	it("is a whole percent from 1 to 99, and nothing else", () => {
		expect(retentionFromPercent("92")).toBe(0.92);
		expect(retentionFromPercent("1")).toBe(0.01);
		expect(retentionFromPercent("99")).toBe(0.99);
		for (const bad of ["0", "100", "92.5", "", null, "abc", "-5"]) expect(retentionFromPercent(bad)).toBe(null);
	})

	it("pressed Good every time, waits the learning step and then ever longer, shorter the higher the retention", () => {
		const at90 = goodIntervals(0.9), at97 = goodIntervals(0.97);
		expect(shortWait(at90[0])).toBe("10m");
		for (const waits of [at90, at97]) waits.slice(1).forEach((wait, i) => expect(wait).toBeGreaterThan(waits[i]));
		expect(at97[3]).toBeLessThan(at90[3]);
	})

	it("stops at ten waits or the first past five years", () => {
		expect(goodIntervals(0.97)).toHaveLength(10);
		const at80 = goodIntervals(0.8);
		expect(at80.at(-1)).toBeGreaterThan(5 * 365 * 864e5);
		expect(at80.slice(0, -1).every(wait => wait <= 5 * 365 * 864e5)).toBe(true);
	})

	it("is said short: minutes, hours, days, months, years", () => {
		expect([10 * 6e4, 3 * 36e5, 3 * 864e5, 70 * 864e5, 600 * 864e5].map(shortWait)).toEqual(["10m", "3h", "3d", "2mo", "1.6y"]);
	})
})
