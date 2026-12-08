import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"

const css = readFileSync(resolve(process.cwd(), "src/app.css"), "utf8");

// vitest hands a .css import over empty, so the rules are read off the
// file: every innermost `selectors { declarations }` pair
const rules = (() => {
	const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
	const found = [];
	let start = 0;
	for (let i = 0; i < text.length; i++) {
		if (text[i] === "{") start = i;
		else if (text[i] === "}" && start !== null) {
			const head = text.slice(0, start);
			const selector = head.slice(Math.max(head.lastIndexOf("}"), head.lastIndexOf("{"), head.lastIndexOf(";")) + 1).trim();
			found.push({ selector, body: text.slice(start + 1, i) });
			start = null;
		}
	}
	return found;
})();

const limitsWith = (el, declaration) =>
	rules.some(rule => rule.body.includes(declaration) && el.matches(rule.selector));

const loneBoard = cls => {
	document.body.innerHTML = `
		<div class="${cls}">
			<div class="card-side" data-board-align="center">
				<div class="single-board-block"><div class="board-container"></div></div>
			</div>
		</div>`;
	return document.querySelector(".board-container");
}

describe("a lone board's width limit", () => {
	const edgeCap = "max-width: calc(100% - 2 * (var(--solo-board-edge)";

	it("keeps a card's board the edge's distance from its sides", () => {
		expect(limitsWith(loneBoard("flashcard card-surface"), edgeCap)).toBe(true);
	});

	it("leaves a deck intro or article its full column", () => {
		expect(limitsWith(loneBoard("flashcard description-view"), edgeCap)).toBe(false);
	});
});
