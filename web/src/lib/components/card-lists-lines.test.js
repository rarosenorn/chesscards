import { describe, it, expect, beforeAll } from "vitest"
import { mount, unmount, tick, createRawSnippet } from "svelte"
import CardBrowser from "./CardBrowser.svelte"
import SampleCardPicker from "./SampleCardPicker.svelte"

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const card = { id: "a", front: [
	{ type: "chessboards", content: [{ fen: START, moves: ["e4", "e5"], annotations: {}, orientation: "w" }] },
	{ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Or {2.Nf3 Nc6} here" }] }] } }
], back: [] };

beforeAll(() => {
	globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
	globalThis.AudioContext = class { constructor() { this.state = "running" } createBufferSource() { return { connect() {}, start() {} } } };
	Element.prototype.getAnimations ??= () => [];
	const lists = new WeakMap();
	SVGSVGElement.prototype.createSVGTransform ??= () => ({ setTranslate() {}, setScale() {}, setRotate() {} });
	if (!Object.getOwnPropertyDescriptor(SVGElement.prototype, "transform")) {
		Object.defineProperty(SVGElement.prototype, "transform", { get() {
			if (!lists.has(this)) { const items = []; lists.set(this, { baseVal: { get numberOfItems() { return items.length }, appendItem: t => (items.push(t), t), removeItem: i => items.splice(i, 1)[0], getItem: i => items[i], clear: () => { items.length = 0 } } }); }
			return lists.get(this);
		} });
	}
});

describe("a card's lines of moves in a list of cards", () => {
	it("read without braces in the read-only card browser and the sample card picker", async () => {
		for (const [Component, props, cell] of [[CardBrowser, { cards: [card] }, "tbody td"], [SampleCardPicker, { cards: [card], previewIds: [], footer: createRawSnippet(() => ({ render: () => "<span></span>" })) }, "tbody .row-label"]]) {
			const target = document.createElement("div");
			document.body.append(target);
			const app = mount(Component, { target, props });
			await tick();
			expect(target.querySelector(cell).textContent).toContain("Or 2.Nf3 Nc6 here");
			unmount(app);
			target.remove();
		}
	});
});
