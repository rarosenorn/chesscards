import { describe, it, expect, beforeAll, vi } from "vitest"
import { mount, unmount, tick } from "svelte"
import Chessboard from "./Chessboard.svelte"
import { DEFAULT_BOARD_PREFS } from "$lib/board-prefs.js"

vi.mock("$app/forms", () => ({ enhance: () => ({ destroy() {} }) }));
vi.mock("$app/navigation", () => ({ beforeNavigate: () => {} }));
vi.mock("$app/environment", () => ({ browser: true }));

describe("the last move's tint", () => {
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
	});

	const tinted = async prefs => {
		const target = document.createElement("div");
		document.body.appendChild(target);
		const board = { fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", moves: ["e4"], openAt: 1, annotations: {}, orientation: "w" };
		const app = mount(Chessboard, { target, props: { board }, context: new Map([["boardPrefs", () => ({ ...DEFAULT_BOARD_PREFS, ...prefs })]]) });
		await tick();
		await tick();
		const count = target.querySelectorAll(".marker-last-move").length;
		unmount(app);
		target.remove();
		return count;
	};

	it("is on the move the board opens on, unless Highlight last move is Never", async () => {
		expect(await tinted({})).toBe(2);
		expect(await tinted({ highlightLastMove: false })).toBe(0);
		expect(await tinted({ highlightLastMove: false, highlightEveryMove: true })).toBe(0);
	});
});
