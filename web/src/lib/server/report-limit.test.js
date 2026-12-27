import { it, expect } from "vitest"
import { takeReport } from "./report-limit.js"

it("lets five an hour through for each sender and each email", () => {
	for (let i = 0; i < 5; i++) expect(takeReport(["ip1", "a@x"], i)).toBe(true);
	expect(takeReport(["ip1", "b@x"], 10)).toBe(false);
	expect(takeReport(["ip2", "a@x"], 10)).toBe(false);
	expect(takeReport(["ip2", "b@x"], 10)).toBe(true);
	expect(takeReport(["ip1", "a@x"], 60 * 60 * 1000 + 5)).toBe(true);
});
