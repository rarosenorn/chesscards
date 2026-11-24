import { describe, it, expect, beforeAll, vi } from "vitest"
import { mount, unmount, tick } from "svelte"

vi.mock("$app/forms", () => ({ enhance: () => ({ destroy() {} }) }));
vi.mock("$app/navigation", () => ({ beforeNavigate: () => {} }));
vi.mock("$app/environment", () => ({ browser: true }));

const { default: CardBlockEdit } = await import("./CardBlockEdit.svelte");
const { boardCaret } = await import("$lib/block-caret-state.svelte.js");

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const KINGS = "4k3/8/8/8/8/8/8/4K3 w - - 0 1";
const text = words => ({ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] } });
const boardOf = fen => ({ fen, moves: [], annotations: {}, orientation: "w" });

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
	Range.prototype.getBoundingClientRect ??= () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 });
});

const settle = async () => { for (let i = 0; i < 5; i++) { await tick(); await new Promise(resolve => setTimeout(resolve)); } };

const paste = (target, clipboard) => {
	const event = new Event("paste", { bubbles: true, cancelable: true });
	Object.defineProperty(event, "clipboardData", { value: { getData: type => type === "text/plain" ? clipboard : "", types: ["text/plain"] } });
	target.dispatchEvent(event);
	return event;
}

const open = async front => {
	const onSave = vi.fn(async () => {});
	const target = document.createElement("div");
	document.body.append(target);
	const app = mount(CardBlockEdit, { target, props: { card: { front, back: [text("Back")] }, onSave, onCancel: () => {} } });
	await settle();
	const doc = target.querySelector(".ProseMirror");
	const buttons = label => [...target.querySelectorAll("button")].filter(el => el.textContent.trim() === label);
	// every open board editor's Save, then the card's
	const saved = async () => {
		while (buttons("Save").length > 1) {
			buttons("Save")[0].click();
			await settle();
		}
		buttons("Save")[0].click();
		await settle();
		return JSON.parse(onSave.mock.calls.at(-1)[0]);
	}
	const stage = () => target.querySelector(".stage-segments [aria-selected=true]")?.textContent.trim();
	const undo = async () => {
		doc.dispatchEvent(new KeyboardEvent("keydown", { key: "z", code: "KeyZ", ctrlKey: true, bubbles: true, cancelable: true }));
		await settle();
	}
	return { target, doc, saved, stage, undo, close: () => { unmount(app); target.remove(); } };
}

const boardsIn = side => side.filter(block => block.type === "chessboards").flatMap(block => block.content);
const textIn = side => JSON.stringify(side.filter(block => block.type === "text"));

describe("pasting a FEN or PGN into the text", () => {
	it("a FEN becomes a board under the line, its editor on the moves stage", async () => {
		const view = await open([text("Front")]);
		expect(paste(view.doc, ` ${KINGS}\n`).defaultPrevented).toBe(true);
		await settle();
		expect(view.stage()).toBe("(2) Moves");
		const side = await view.saved();
		expect(side.map(block => block.type)).toEqual(["text", "chessboards"]);
		expect(textIn(side)).toContain('"Front"');
		expect(boardsIn(side).map(b => [b.fen, b.moves])).toEqual([[KINGS, []]]);
		view.close();
	})

	it("a PGN becomes a board of its start and main line", async () => {
		const view = await open([text("Front")]);
		paste(view.doc, '[Event "Live Chess"]\n\n1. e4 {[%clk 0:02:59]} e5\n2. Nf3 Nc6 1-0');
		await settle();
		expect(view.stage()).toBe("(2) Moves");
		const side = await view.saved();
		expect(boardsIn(side).map(b => [b.fen, b.moves])).toEqual([[START, ["e4", "e5", "Nf3", "Nc6"]]]);
		view.close();
	})

	it("a move line without tags counts as a PGN", async () => {
		const view = await open([text("Front")]);
		paste(view.doc, "1.d4 d5 2.c4");
		await settle();
		const side = await view.saved();
		expect(boardsIn(side).map(b => b.moves)).toEqual([["d4", "d5", "c4"]]);
		view.close();
	})

	it("a bare move or plain text is left to the normal paste", async () => {
		const view = await open([text("Front")]);
		paste(view.doc, " e4");
		await settle();
		paste(view.doc, " Version 2.0 of the plan");
		await settle();
		const side = await view.saved();
		expect(boardsIn(side)).toEqual([]);
		expect(textIn(side)).toContain("Front e4 Version 2.0 of the plan");
		view.close();
	})

	it("one undo turns the board back into the pasted text", async () => {
		const view = await open([text("Front")]);
		paste(view.doc, "1. e4 e5");
		await settle();
		await view.undo();
		const side = await view.saved();
		expect(boardsIn(side)).toEqual([]);
		expect(textIn(side)).toContain("1. e4 e5");
		view.close();
	})

	it("at the caret beside a board it joins that row", async () => {
		const view = await open([text("Front"), { type: "chessboards", content: [boardOf(START)] }]);
		paste(view.doc, KINGS);
		await settle();
		const side = await view.saved();
		expect(side.map(block => block.type)).toEqual(["text", "chessboards"]);
		expect(boardsIn(side).map(b => b.fen)).toEqual([START, KINGS]);
		view.close();
	})
})

describe("pasting after copying a board", () => {
	const copyBoard = async view => {
		const written = [];
		Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async text => { written.push(text) } } });
		view.doc.dispatchEvent(new KeyboardEvent("keydown", { key: "c", code: "KeyC", ctrlKey: true, bubbles: true, cancelable: true }));
		await settle();
		return written;
	}
	const withLine = { ...boardOf(START), moves: ["e4", "e5"] };

	it("the copy puts the board's PGN on the system clipboard, and pasting that back gives the whole board", async () => {
		const view = await open([text("Front"), { type: "chessboards", content: [{ ...withLine, annotations: { 1: { arrows: [{ type: "success", from: "g1", to: "f3" }] } } }] }]);
		expect(await copyBoard(view)).toEqual(["1. e4 e5"]);
		paste(view.doc, "1. e4 e5\r\n");
		await settle();
		const side = await view.saved();
		expect(boardsIn(side).map(b => [b.moves, Object.keys(b.annotations ?? {})])).toEqual([[["e4", "e5"], ["1"]], [["e4", "e5"], ["1"]]]);
		view.close();
	})

	it("text copied since pastes as text, not the old board", async () => {
		const view = await open([text("Front"), { type: "chessboards", content: [withLine] }]);
		await copyBoard(view);
		view.doc.dispatchEvent(new KeyboardEvent("keydown", { key: "v", code: "KeyV", ctrlKey: true, bubbles: true, cancelable: true }));
		paste(view.doc, "hello");
		await settle();
		const side = await view.saved();
		expect(boardsIn(side)).toHaveLength(1);
		expect(textIn(side)).toContain("hello");
		view.close();
	})

	it("a FEN copied since makes its own board", async () => {
		const view = await open([text("Front"), { type: "chessboards", content: [withLine] }]);
		await copyBoard(view);
		paste(view.doc, KINGS);
		await settle();
		const side = await view.saved();
		expect(boardsIn(side).map(b => [b.fen, b.moves])).toEqual([[START, ["e4", "e5"]], [KINGS, []]]);
		view.close();
	})
})

describe("Ctrl+Shift+V", () => {
	const keys = (view, type) => view.doc.dispatchEvent(new KeyboardEvent(type, { key: "V", code: "KeyV", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));

	it("pastes a FEN as text; a plain Ctrl+V after it makes the board again", async () => {
		const view = await open([text("Front")]);
		keys(view, "keydown");
		paste(view.doc, ` ${KINGS}`);
		keys(view, "keyup");
		await settle();
		paste(view.doc, "1. e4");
		await settle();
		const side = await view.saved();
		expect(textIn(side)).toContain(`Front ${KINGS}`);
		expect(boardsIn(side).map(b => b.moves)).toEqual([["e4"]]);
		view.close();
	})

	it("pastes a copied board's FEN as text", async () => {
		const view = await open([text("Front"), { type: "chessboards", content: [boardOf(START)] }]);
		Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => {} } });
		view.doc.dispatchEvent(new KeyboardEvent("keydown", { key: "c", code: "KeyC", ctrlKey: true, bubbles: true, cancelable: true }));
		await settle();
		keys(view, "keydown");
		paste(view.doc, START);
		keys(view, "keyup");
		await settle();
		const side = await view.saved();
		expect(boardsIn(side)).toHaveLength(1);
		expect(textIn(side)).toContain(START);
		view.close();
	})
})

describe("pasting over what is there", () => {
	const ROOK = "4k3/8/8/8/8/8/8/R3K3 w Q - 0 1";

	it("a second paste beside the first board also undoes to its text", async () => {
		const view = await open([text("Front")]);
		paste(view.doc, KINGS);
		await settle();
		paste(view.doc, "1. e4 e5");
		await settle();
		await view.undo();
		const side = await view.saved();
		expect(boardsIn(side).map(b => b.fen)).toEqual([KINGS]);
		expect(textIn(side)).toContain("1. e4 e5");
		view.close();
	})

	it("replaces selected boards", async () => {
		const view = await open([text("Front"), { type: "chessboards", content: [boardOf(START), boardOf(KINGS)] }]);
		boardCaret.anchor = 0;
		paste(view.doc, ROOK);
		await settle();
		const side = await view.saved();
		expect(boardsIn(side).map(b => b.fen)).toEqual([ROOK]);
		view.close();
	})

	it("replaces selected text", async () => {
		const view = await open([text("Front and more")]);
		view.doc.editor.commands.setTextSelection({ from: 1, to: 6 });
		paste(view.doc, KINGS);
		await settle();
		const side = await view.saved();
		expect(textIn(side)).not.toContain("Front");
		expect(textIn(side)).toContain("and more");
		expect(boardsIn(side).map(b => b.fen)).toEqual([KINGS]);
		view.close();
	})

	it("survives the editor's own paste rules changing the pasted text", async () => {
		const view = await open([text("Front")]);
		paste(view.doc, '[Event "Casual _blitz_ game"]\n\n1. e4 e5');
		await settle();
		const side = await view.saved();
		expect(boardsIn(side).map(b => b.moves)).toEqual([["e4", "e5"]]);
		expect(textIn(side)).toContain('"Front"');
		expect(textIn(side)).not.toContain("blitz");
		view.close();
	})
})
