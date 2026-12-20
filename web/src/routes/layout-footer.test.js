import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"
import { compile } from "svelte/compiler"

// The footer's rule for study pages names the study card's button row, which is
// another component's: compiled as this component's own, Svelte drops it unused.
const keepsStudyRule = source => {
	const { css } = compile(source, { filename: "+layout.svelte", css: "external" });
	return /\.flashcard-btn-row\) footer:where\([^)]*\) \{\s*display: none/.test(css.code);
};

describe("the footer", () => {
	it("keeps the rule that hides it on a study page", () => {
		expect(keepsStudyRule(readFileSync("src/routes/+layout.svelte", "utf8"))).toBe(true);
	})
})
