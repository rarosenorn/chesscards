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

// a laid-out cell, top to bottom: header strip, board face, bar, move line;
// an open editor spans the whole row
const SPANS = { "board-cell": [0, 500], "board-header": [10, 30], board: [32, 432], "button-row": [432, 460], "move-line": [460, 486], editor: [10, 470, 800] };
const rectOf = (top, bottom, right = 400) => ({ left: 0, right, top, bottom, width: right, height: bottom - top });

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

// the tints over all the boards selected, each as [top, height, width]; the
// first board's editor open when asked
const selectAll = async (boards, { editFirst = false } = {}) => {
	const target = document.createElement("div");
	document.body.append(target);
	const app = mount(CardBlockEdit, { target, props: { card: { front: [text("Front"), { type: "chessboards", content: boards }], back: [text("Back")] }, onSave: async () => {}, onCancel: () => {} } });
	await settle();
	if (editFirst) {
		target.querySelector(".edit-btn").click();
		await settle();
	}
	boardCaret.index = boards.length;
	boardCaret.anchor = 0;
	await settle();
	const tints = [...target.querySelectorAll(".range-overlay")].map(el => [el.style.top, el.style.height, el.style.width]);
	unmount(app);
	target.remove();
	return tints;
}

describe("the tint over selected boards", () => {
	it("runs from the header strip to the move line", async () => {
		const tints = await selectAll([boardOf(["e4", "e5"]), boardOf(["d4"])]);
		expect(tints.map(([top, height]) => [top, height])).toEqual([["10px", "476px"], ["10px", "476px"]]);
	})

	it("ends at the bar on a board without moves", async () => {
		expect(await selectAll([boardOf([])])).toEqual([["10px", "450px", "400px"]]);
	})

	it("covers the whole of an open editor, its moves panel too", async () => {
		expect(await selectAll([boardOf(["e4"])], { editFirst: true })).toEqual([["10px", "460px", "800px"]]);
	})

	it("does not reach for a board on another row: an open editor keeps its own width", async () => {
		const tints = await selectAll([boardOf(["e4"]), boardOf([])], { editFirst: true });
		expect(tints).toEqual([["10px", "460px", "800px"], ["10px", "450px", "400px"]]);
	})
})
