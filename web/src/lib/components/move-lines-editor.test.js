import { describe, it, expect, beforeAll, vi } from "vitest"
import { mount, unmount, tick } from "svelte"
import { TextSelection } from "@tiptap/pm/state"

vi.mock("$app/forms", () => ({ enhance: () => ({ destroy() {} }) }));
vi.mock("$app/navigation", () => ({ beforeNavigate: () => {} }));
vi.mock("$app/environment", () => ({ browser: true }));

const { default: CardBlockEdit } = await import("./CardBlockEdit.svelte");

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const text = words => ({ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] } });
const boardOf = moves => ({ fen: START, moves, annotations: {}, orientation: "w" });
const ITALIAN = ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5"];
const SICILIAN = ["e4", "c5", "Nf3", "d6"];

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

const settle = async () => { for (let i = 0; i < 6; i++) { await tick(); await new Promise(resolve => setTimeout(resolve)); } };

const open = async (front, back = [text("Back")]) => {
	const target = document.createElement("div");
	document.body.append(target);
	const app = mount(CardBlockEdit, { target, props: { card: { front, back }, onSave: async () => {}, onCancel: () => {} } });
	await settle();
	const editors = [...target.querySelectorAll(".ProseMirror")].map(dom => dom.editor);
	const lastBlock = editor => {
		let at = null;
		editor.state.doc.forEach((node, pos) => { if (node.isTextblock) at = { pos, node } });
		return at;
	};
	const type = (editor, words) => {
		const { pos, node } = lastBlock(editor);
		const end = pos + node.nodeSize - 1;
		editor.view.dispatch(editor.state.tr.insertText(words, end));
	};
	const caretAt = (editor, offset) => {
		const { pos } = lastBlock(editor);
		editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, pos + 1 + offset)));
	};
	const lastText = editor => lastBlock(editor).node.textContent;
	const side = i => target.querySelectorAll(".ProseMirror")[i];
	const openPanel = async () => {
		target.querySelector('[title="Insert moves from a board"]').click();
		await settle();
		return {
			field: target.querySelector('.move-dialog input[aria-label="Moves"]'),
			board: [...target.querySelectorAll(".move-dialog label")].find(l => l.textContent.trim().startsWith("Board"))?.querySelector("select"),
			note: () => target.querySelector(".move-dialog .note").textContent.trim(),
			insert: async () => { [...target.querySelectorAll(".move-dialog button")].find(b => b.textContent === "Insert").click(); await settle(); }
		};
	};
	return { target, editors, type, caretAt, lastText, side, openPanel, close: () => { unmount(app); target.remove(); } };
}

describe("a line of moves in the editor", () => {
	it("is plain text; one not written the one right way is underlined from where it goes wrong", async () => {
		const view = await open([{ type: "chessboards", content: [boardOf(ITALIAN)] }, text("Also ")]);
		const front = view.editors[0];
		view.type(front, "{3...Nf6 4.Ng5} or {3...Nf6 Ng5} or {3...Nf6 4.Nh9} or {3...Nf6  4.Ng5} or {4.0-0}");
		await settle();
		expect(view.lastText(front)).toBe("Also {3...Nf6 4.Ng5} or {3...Nf6 Ng5} or {3...Nf6 4.Nh9} or {3...Nf6  4.Ng5} or {4.0-0}");
		expect(view.side(0).querySelector(".line-code")).toBeNull();
		expect([...view.side(0).querySelectorAll(".line-code-invalid")].map(el => el.textContent)).toEqual(["Ng5", "4.Nh9", "  4.Ng5", "4.0-0"]);
		view.close();
	})

	it("waits, while the editor has focus, for the move being typed: the word at the caret, or one space just typed", async () => {
		const view = await open([{ type: "chessboards", content: [boardOf(ITALIAN)] }, text("Also ")]);
		const front = view.editors[0];
		const red = () => [...view.side(0).querySelectorAll(".line-code-invalid")].map(el => el.textContent);
		const focus = on => front.view.dispatch(front.state.tr.setMeta(on ? "focus" : "blur", {}));
		view.type(front, "{3...Nf6 4.N}");
		focus(true);
		view.caretAt(front, "Also {3...Nf6 4.N".length);
		await settle();
		expect(red()).toEqual([]);
		view.caretAt(front, "Also {3...Nf6 4.N}".length);
		await settle();
		expect(red()).toEqual(["4.N"]);
		view.caretAt(front, "Also {3...Nf6 4.N".length);
		focus(false);
		await settle();
		expect(red()).toEqual(["4.N"]);
		view.close();

		const spaced = await open([{ type: "chessboards", content: [boardOf(ITALIAN)] }, text("Also ")]);
		const editor = spaced.editors[0];
		const redIn = () => [...spaced.side(0).querySelectorAll(".line-code-invalid")].map(el => el.textContent);
		spaced.type(editor, "{3...Nf6 } {3...Nh9 4.N} {3...Nf6  }");
		editor.view.dispatch(editor.state.tr.setMeta("focus", {}));
		spaced.caretAt(editor, "Also {3...Nf6 ".length);
		await settle();
		expect(redIn()).toEqual(["3...Nh9 4.N", "  "]);
		spaced.caretAt(editor, "Also {3...Nf6 } {3...Nh9 4.N".length);
		await settle();
		expect(redIn()).toEqual([" ", "3...Nh9 4.N", "  "]);
		spaced.caretAt(editor, "Also {3...Nf6 } {3...Nh9 4.N} {3...Nf6  ".length);
		await settle();
		expect(redIn()).toEqual([" ", "3...Nh9 4.N", "  "]);
		spaced.close();
	})

	it("takes moves pasted from a rendered card as plain text, not as moves of their own", async () => {
		const view = await open([{ type: "chessboards", content: [boardOf(ITALIAN)] }, text("Also ")]);
		const front = view.editors[0];
		front.commands.insertContent('<span class="move-ref" data-move-ref="1" data-from="5" data-moves="Nf6 Ng5" data-at="1">3…Nf6</span>');
		await settle();
		expect(JSON.stringify(front.getJSON())).not.toContain("moveRef");
		expect(view.lastText(front)).toContain("3…Nf6");
		view.close();
	})

	it("opens a card or draft still holding the old move marks with their words as text, not empty", async () => {
		const marked = { type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [
			{ type: "text", text: "Also " },
			{ type: "text", text: "3…Nf6", marks: [{ type: "bold" }, { type: "moveRef", attrs: { board: 1, from: 5, moves: "Nf6", at: 1 } }] }
		] }] } };
		const view = await open([{ type: "chessboards", content: [boardOf(ITALIAN)] }, marked]);
		const front = view.editors[0];
		expect(view.lastText(front)).toBe("Also 3…Nf6");
		expect(front.getJSON().content.at(-1).content[1].marks).toEqual([{ type: "bold" }]);
		view.close();
	})

	it("plays on the nearest board above, or the one it names", async () => {
		const view = await open([
			{ type: "chessboards", content: [boardOf(ITALIAN)] },
			text("Italian."),
			{ type: "chessboards", content: [boardOf(SICILIAN)] },
			text("Sicilian ")
		]);
		const front = view.editors[0];
		view.type(front, "{3.d4} {1 3...Nf6} {3...Nf6}");
		await settle();
		expect([...view.side(0).querySelectorAll(".line-code-invalid")].map(el => el.textContent)).toEqual(["3...Nf6"]);
		view.close();
	})

	it("on the back, before the back's boards, plays on the front's last board", async () => {
		const view = await open([text("Front"), { type: "chessboards", content: [boardOf(ITALIAN)] }], [text("Back "), { type: "chessboards", content: [boardOf(SICILIAN)] }]);
		const back = view.editors[1];
		let first = null;
		back.state.doc.forEach((node, pos) => { if (node.isTextblock && first == null) first = pos + node.nodeSize - 1 });
		back.view.dispatch(back.state.tr.insertText("{3...Nf6} {1 3...Nf6}", first));
		await settle();
		expect([...view.side(1).querySelectorAll(".line-code-invalid")].map(el => el.textContent)).toEqual(["1 3...Nf6"]);
		view.close();
	})

	it("is checked again when the front's boards change, with no edit to the back", async () => {
		const view = await open([text("Front"), { type: "chessboards", content: [boardOf(ITALIAN)] }], [text("Back ")]);
		const [front, back] = view.editors;
		view.type(back, "{3...Nf6}");
		await settle();
		expect(view.side(1).querySelector(".line-code-invalid")).toBeNull();
		let blockPos = null;
		front.state.doc.forEach((node, pos) => { if (node.type.name === "chessboardBlock") blockPos = pos });
		front.view.dispatch(front.state.tr.delete(blockPos, blockPos + front.state.doc.nodeAt(blockPos).nodeSize));
		await settle();
		expect(view.side(1).querySelector(".line-code-invalid")?.textContent).toBe("3...Nf6");
		view.close();
	})

	it("takes a Ctrl+click as any click: the caret goes there, no board plays", async () => {
		const view = await open([{ type: "chessboards", content: [boardOf(ITALIAN)] }, text("Also ")]);
		const front = view.editors[0];
		view.type(front, "{3...Nf6 4.Ng5}");
		await settle();
		let block = null;
		front.state.doc.forEach((node, p) => { if (node.isTextblock) block = p });
		const onNg5 = block + 1 + "Also {3...Nf6 4.N".length;
		expect(front.view.someProp("handleClick", f => f(front.view, onNg5, { ctrlKey: true }))).toBeFalsy();
		await settle();
		expect(view.target.querySelector('.board-cell .board g[data-square="g5"]')).toBeNull();
		view.close();
	})
})

describe("the Insert moves panel", () => {
	it("writes the line as text at the caret, numbered as it is typed", async () => {
		const view = await open([{ type: "chessboards", content: [boardOf(ITALIAN)] }, text("Also ")]);
		const front = view.editors[0];
		front.commands.focus();
		view.caretAt(front, 5);
		await settle();
		const panel = await view.openPanel();
		panel.field.value = "c3 Nf6 d4";
		panel.field.dispatchEvent(new Event("input", { bubbles: true }));
		await settle();
		await panel.insert();
		expect(view.lastText(front)).toBe("Also {4.c3 Nf6 5.d4}");
		view.close();
	})

	it("opens on the board nearest above the caret, and names a board only when it is not that one", async () => {
		const view = await open([
			{ type: "chessboards", content: [boardOf(ITALIAN)] },
			text("Italian."),
			{ type: "chessboards", content: [boardOf(SICILIAN)] },
			text("Sicilian ")
		]);
		const front = view.editors[0];
		front.commands.focus();
		view.caretAt(front, 9);
		await settle();
		const panel = await view.openPanel();
		expect(panel.board.value).toBe("2");
		panel.board.value = "1";
		panel.board.dispatchEvent(new Event("change", { bubbles: true }));
		await settle();
		panel.field.value = "c3";
		panel.field.dispatchEvent(new Event("input", { bubbles: true }));
		await settle();
		await panel.insert();
		expect(view.lastText(front)).toBe("Sicilian {1 4.c3}");
		view.close();
	})

	it("opens on the line at the caret and rewrites it in place", async () => {
		const view = await open([{ type: "chessboards", content: [boardOf(ITALIAN)] }, text("Also ")]);
		const front = view.editors[0];
		view.type(front, "{3...Nf6 4.Ng5} then");
		front.commands.focus();
		view.caretAt(front, "Also {3...Nf6 4.Ng5}".length);
		await settle();
		const panel = await view.openPanel();
		expect(panel.field.value).toBe("3...Nf6 4.Ng5");
		expect(panel.note()).toBe("3…Nf6 4.Ng5");
		panel.field.value = "Nf6 d3";
		panel.field.dispatchEvent(new Event("input", { bubbles: true }));
		await settle();
		await panel.insert();
		expect(view.lastText(front)).toBe("Also {3...Nf6 4.d3} then");
		view.close();
	})

	it("keeps a line's annotations through a rewrite, and writes those typed in the field", async () => {
		const view = await open([{ type: "chessboards", content: [boardOf(ITALIAN)] }, text("Also ")]);
		const front = view.editors[0];
		view.type(front, "{3...Nf6? 4.Ng5!}");
		front.commands.focus();
		view.caretAt(front, "Also {3...Nf6".length);
		await settle();
		const panel = await view.openPanel();
		expect(panel.field.value).toBe("3...Nf6? 4.Ng5!");
		panel.field.value = "Nf6? Ng5! d5!?";
		panel.field.dispatchEvent(new Event("input", { bubbles: true }));
		await settle();
		expect(panel.note()).toBe("3…Nf6? 4.Ng5! d5!?");
		await panel.insert();
		expect(view.lastText(front)).toBe("Also {3...Nf6? 4.Ng5! d5!?}");
		view.close();
	})

	it("keeps a line's bold through a rewrite", async () => {
		const view = await open([{ type: "chessboards", content: [boardOf(ITALIAN)] }, text("Also ")]);
		const front = view.editors[0];
		view.type(front, "{3...Nf6}");
		let block = 0;
		front.state.doc.forEach((node, pos) => { if (node.isTextblock) block = pos + 1 });
		front.view.dispatch(front.state.tr.addMark(block + 5, block + 14, front.schema.marks.bold.create()));
		front.commands.focus();
		view.caretAt(front, "Also {3...Nf6".length);
		await settle();
		const panel = await view.openPanel();
		panel.field.value = "Nf6 d3";
		panel.field.dispatchEvent(new Event("input", { bubbles: true }));
		await settle();
		await panel.insert();
		const nodes = front.getJSON().content.at(-1).content;
		expect(nodes.map(n => n.text)).toEqual(["Also ", "{3...Nf6 4.d3}"]);
		expect(nodes[1].marks).toEqual([{ type: "bold" }]);
		view.close();
	})

	it("puts the line in at the caret when the one it opened on is gone by Insert", async () => {
		const view = await open([{ type: "chessboards", content: [boardOf(ITALIAN)] }, text("Also ")]);
		const front = view.editors[0];
		view.type(front, "{3...Nf6} end");
		front.commands.focus();
		view.caretAt(front, "Also {3...Nf6}".length);
		await settle();
		const panel = await view.openPanel();
		let block = 0;
		front.state.doc.forEach((node, pos) => { if (node.isTextblock) block = pos + 1 });
		front.view.dispatch(front.state.tr.delete(block + 5, block + 14));
		await panel.insert();
		expect(view.lastText(front)).toContain("end");
		expect(view.lastText(front)).toContain("{3...Nf6}");
		view.close();
	})
})
