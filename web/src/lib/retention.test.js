import { describe, it, expect } from "vitest"
import { retentionFromPercent, percentText, goodIntervals, waitText } from "./retention.js"

describe("desired retention", () => {
	it("is a percent from 0.1 to 99.9 in tenths, and nothing else", () => {
		expect(retentionFromPercent("92")).toBe(0.92);
		expect(retentionFromPercent("92.5")).toBe(0.925);
		expect(retentionFromPercent("93.0")).toBe(0.93);
		expect(retentionFromPercent("92.50")).toBe(0.925);
		expect(retentionFromPercent(" 92.3 ")).toBe(0.923);
		expect(retentionFromPercent("0.1")).toBe(0.001);
		expect(retentionFromPercent("99.9")).toBe(0.999);
		expect(retentionFromPercent(92.5)).toBe(0.925);
		for (const bad of ["0", "0.0", "0.04", "100", "99.95", "92.55", "92.", ".5", "", null, undefined, "abc", "-5", "9.25e1"]) expect(retentionFromPercent(bad)).toBe(null);
	})

	it("is shown with its one decimal, a whole percent too", () => {
		expect([0.925, 0.93, 0.95, 0.001, 0.999].map(percentText)).toEqual(["92.5", "93.0", "95.0", "0.1", "99.9"]);
		expect(percentText(retentionFromPercent("92.3"))).toBe("92.3");
	})

	it("pressed Good every time, waits the learning step and then ever longer, shorter the higher the retention", () => {
		const at90 = goodIntervals(0.9), at97 = goodIntervals(0.97);
		expect(waitText(at90[0])).toBe("10 minutes");
		for (const waits of [at90, at97]) waits.slice(1).forEach((wait, i) => expect(wait).toBeGreaterThan(waits[i]));
		expect(at97[3]).toBeLessThan(at90[3]);
	})

	it("stops at ten waits or the first past five years", () => {
		expect(goodIntervals(0.97)).toHaveLength(10);
		const at80 = goodIntervals(0.8);
		expect(at80.at(-1)).toBeGreaterThan(5 * 365 * 864e5);
		expect(at80.slice(0, -1).every(wait => wait <= 5 * 365 * 864e5)).toBe(true);
	})

	it("is said in minutes, hours, days, months, years", () => {
		expect([10 * 6e4, 3 * 36e5, 864e5, 3 * 864e5, 70 * 864e5, 600 * 864e5].map(waitText)).toEqual(["10 minutes", "3 hours", "1 day", "3 days", "2.3 months", "1.6 years"]);
	})
})
