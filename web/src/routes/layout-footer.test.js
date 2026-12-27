import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"
import { compile } from "svelte/compiler"

// The pages the footer hides on are found by other components' elements:
// compiled as this component's own, Svelte would drop such a rule unused.
const hidingRule = () => {
	const { css } = compile(readFileSync("src/routes/+layout.svelte", "utf8"), { filename: "+layout.svelte", css: "external" });
	return css.code.match(/footer\.zen-hidden[^{]*\{\s*display: none/)?.[0] ?? "";
};

describe("the footer", () => {
	it("is hidden on a study page", () => {
		expect(hidingRule()).toMatch(/\.flashcard-btn-row\) footer/);
		// out of cards: the congratulations, or a cram that is through
		expect(hidingRule()).toMatch(/\.deck-done\) footer/);
	})

	// Browse and the sample card picker fill the window with their own scroller
	it("is hidden on the pages that fill the window", () => {
		expect(hidingRule()).toMatch(/> \.browse-container\) footer/);
		expect(hidingRule()).toMatch(/> \.picker-container\) footer/);
	})
})
