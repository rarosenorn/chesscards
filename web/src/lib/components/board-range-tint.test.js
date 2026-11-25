import { describe, it, expect, beforeAll, vi } from "vitest"
import { mount, unmount, tick } from "svelte"

vi.mock("$app/forms", () => ({ enhance: () => ({ destroy() {} }) }));
vi.mock("$app/navigation", () => ({ beforeNavigate: () => {} }));
vi.mock("$app/environment", () => ({ browser: true }));

const { default: CardBlockEdit } = await import("./CardBlockEdit.svelte");
const { boardCaret } = await import("$lib/block-caret-state.svelte.js");

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const text = words => ({ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] } });
const boardOf = moves => ({ fen: START, moves, annotations: {}, orientation: "w" });

// a laid-out cell, top to bottom: header strip, board face, bar, move line
const SPANS = { "board-cell": [0, 500], "board-header": [10, 30], board: [32, 432], "button-row": [432, 460], "move-line": [460, 486] };
const rectOf = (top, bottom) => ({ left: 0, right: 400, top, bottom, width: 400, height: bottom - top });

beforeAll(() => {
	globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
	globalThis.AudioContext = class { constructor() { this.state = "running" } createBufferSource() { return { connect() {}, start() {} } } };
	Object.defineProperty(HTMLElement.prototype, "offsetParent", { configurable: true, get() { return this.parentNode } });
	Element.prototype.getAnimations ??= () => [];
	const lists = new WeakMap();
	SVGSVGElement.prototype.createSVGTransform ??= () => ({ setTranslate() {}, setScale() {}, setRotate() {} });
	if (!Object.getOwnPropertyDescriptor(SVGElement.prototype, "transform")) {
		Object.defineProperty(SVGElement.prototype, "transform", { get() {
			if (!lists.has(this)) { const items = []; lists.set(this, { baseVal: { get numberOfItems() { return items.length }, appendItem: t => (items.push(t), t), removeItem: i => items.splice(i, 1)[0], getItem: i => items[i], clear: () => { items.length = 0 } } }); }
			return lists.get(this);
		} });
	}
	document.elementFromPoint ??= () => null;
	Range.prototype.getClientRects ??= () => [];
	Range.prototype.getBoundingClientRect ??= () => rectOf(0, 0);
	const measure = Element.prototype.getBoundingClientRect;
	Element.prototype.getBoundingClientRect = function () {
		const span = Object.entries(SPANS).find(([name]) => this.classList?.contains(name))?.[1];
		return span ? rectOf(...span) : measure.call(this);
	};
});

const settle = async () => { for (let i = 0; i < 5; i++) { await tick(); await new Promise(resolve => setTimeout(resolve)); } };

const selectAll = async boards => {
	const target = document.createElement("div");
	document.body.append(target);
	const app = mount(CardBlockEdit, { target, props: { card: { front: [text("Front"), { type: "chessboards", content: boards }], back: [text("Back")] }, onSave: async () => {}, onCancel: () => {} } });
	await settle();
	boardCaret.index = boards.length;
	boardCaret.anchor = 0;
	await settle();
	const tints = [...target.querySelectorAll(".range-overlay")].map(el => [el.style.top, el.style.height]);
	unmount(app);
	target.remove();
	return tints;
}

describe("the tint over selected boards", () => {
	it("runs from the header strip to the move line", async () => {
		const tints = await selectAll([boardOf(["e4", "e5"]), boardOf(["d4"])]);
		expect(tints).toEqual([["10px", "476px"], ["10px", "476px"]]);
	})

	it("ends at the bar on a board without moves", async () => {
		expect(await selectAll([boardOf([])])).toEqual([["10px", "450px"]]);
	})
})
