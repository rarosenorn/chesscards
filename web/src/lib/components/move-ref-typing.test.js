import { describe, it, expect, beforeAll, vi } from "vitest"
import { mount, unmount, tick } from "svelte"
import { undo } from "@tiptap/pm/history"
import { Slice, Fragment } from "@tiptap/pm/model"
import { TextSelection } from "@tiptap/pm/state"

vi.mock("$app/forms", () => ({ enhance: () => ({ destroy() {} }) }));
vi.mock("$app/navigation", () => ({ beforeNavigate: () => {} }));
vi.mock("$app/environment", () => ({ browser: true }));

const { default: CardBlockEdit } = await import("./CardBlockEdit.svelte");
const { editorAsides } = await import("$lib/editor-asides.svelte.js");
const { setBoardCaret, clearBoardCaret } = await import("$lib/block-caret-state.svelte.js");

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
	// the caret at the end of the side's last paragraph, typing as the keyboard does
	const typeAtEnd = (editor, words) => {
		const view = editor.view;
		let end = 0;
		view.state.doc.forEach((node, pos) => { if (node.isTextblock) end = pos + node.nodeSize - 1 });
		editor.commands.setTextSelection(end);
		for (const ch of words) {
			const { from, to } = view.state.selection;
			const handled = view.someProp("handleTextInput", f => f(view, from, to, ch));
			if (!handled) view.dispatch(view.state.tr.insertText(ch, from, to));
		}
	};
	const paste = (editor, words) => {
		const view = editor.view;
		let end = 0;
		view.state.doc.forEach((node, pos) => { if (node.isTextblock) end = pos + node.nodeSize - 1 });
		editor.commands.setTextSelection(end);
		const slice = new Slice(Fragment.from(view.state.schema.text(words)), 0, 0);
		const event = { clipboardData: { getData: type => type === "text/plain" ? words : "" } };
		if (!view.someProp("handlePaste", f => f(view, event, slice))) view.dispatch(view.state.tr.replaceSelection(slice));
	};
	const refs = editor => {
		const out = [];
		editor.state.doc.descendants(node => {
			const mark = node.marks.find(m => m.type.name === "moveRef");
			if (mark) out.push(`${node.text}@${mark.attrs.board}:${mark.attrs.from}`);
		});
		return out;
	};
	const lastText = editor => {
		let last = "";
		editor.state.doc.forEach(node => { if (node.isTextblock) last = node.textContent });
		return last;
	};
	return { target, editors, typeAtEnd, paste, refs, lastText, close: () => { unmount(app); target.remove(); } };
}

describe("a line typed in brackets", () => {
	it("becomes moves on the board above when its bracket closes, and one undo gives the text back", async () => {
		const view = await open([{ type: "chessboards", content: [boardOf(ITALIAN)] }, text("Also ")]);
		const front = view.editors[0];
		view.typeAtEnd(front, "(3...Nf6 4.Ng5)");
		expect(view.refs(front)).toEqual(["3…Nf6@1:5", "4.Ng5@1:5"]);
		expect(view.lastText(front)).toBe("Also (3…Nf6 4.Ng5)");
		undo(front.view.state, front.view.dispatch);
		expect(view.refs(front)).toEqual([]);
		expect(view.lastText(front)).toBe("Also (3...Nf6 4.Ng5)");
		view.close();
	})

	it("stays text when it does not play, and leaves prose in brackets alone", async () => {
		const view = await open([{ type: "chessboards", content: [boardOf(ITALIAN)] }, text("Also ")]);
		const front = view.editors[0];
		view.typeAtEnd(front, "(3...Qh9) (see below) (9.Nf3)");
		expect(view.refs(front)).toEqual([]);
		expect(view.lastText(front)).toBe("Also (3...Qh9) (see below) (9.Nf3)");
		view.close();
	})

	it("goes to the nearest board above, a number in front names another, and a line that only plays elsewhere finds its board", async () => {
		const view = await open([
			{ type: "chessboards", content: [boardOf(ITALIAN)] },
			text("Italian."),
			{ type: "chessboards", content: [boardOf(SICILIAN)] },
			text("Sicilian ")
		]);
		const front = view.editors[0];
		view.typeAtEnd(front, "(2.Nc3)");
		expect(view.refs(front)).toEqual(["2.Nc3@2:2"]);
		view.typeAtEnd(front, " (1 2.Nc3)");
		expect(view.refs(front)).toEqual(["2.Nc3@2:2", "2.Nc3@1:2"]);
		expect(view.lastText(front)).toBe("Sicilian (2.Nc3) (2.Nc3)");
		view.typeAtEnd(front, " (3...Nf6)");
		expect(view.refs(front).at(-1)).toBe("3…Nf6@1:5");
		view.close();
	})

	it("on the back, takes the front's last board when the back has none", async () => {
		const view = await open([text("Front"), { type: "chessboards", content: [boardOf(ITALIAN)] }], [text("Back ")]);
		const back = view.editors[1];
		view.typeAtEnd(back, "(4.c3)");
		expect(view.refs(back)).toEqual(["4.c3@1:6"]);
		view.close();
	})

	it("turns the lines in pasted text into moves, one undo giving the paste back", async () => {
		const view = await open([{ type: "chessboards", content: [boardOf(ITALIAN)] }, text("Note: ")]);
		const front = view.editors[0];
		// the paste scrolls to where it lands, as any paste does
		const dispatched = [];
		const dispatch = front.view.dispatch.bind(front.view);
		front.view.dispatch = tr => { dispatched.push(tr); dispatch(tr); };
		view.paste(front, "Black can also play (3...Nf6 4.d3) or (3...Be7).");
		front.view.dispatch = dispatch;
		expect(dispatched.find(tr => tr.getMeta("paste"))?.scrolledIntoView).toBe(true);
		expect(view.refs(front)).toEqual(["3…Nf6@1:5", "4.d3@1:5", "3…Be7@1:5"]);
		undo(front.view.state, front.view.dispatch);
		expect(view.refs(front)).toEqual([]);
		expect(view.lastText(front)).toBe("Note: Black can also play (3...Nf6 4.d3) or (3...Be7).");
		view.close();
	})
})

describe("the Insert moves panel", () => {
	it("opens on the board nearest above the caret", async () => {
		const view = await open([
			{ type: "chessboards", content: [boardOf(ITALIAN)] },
			text("Italian."),
			{ type: "chessboards", content: [boardOf(SICILIAN)] },
			text("Sicilian")
		]);
		const front = view.editors[0];
		front.commands.focus();
		view.typeAtEnd(front, "!");
		await settle();
		view.target.querySelector('[title="Insert moves from a board"]').click();
		await settle();
		expect(view.target.querySelector(".move-dialog select").value).toBe("2");
		view.close();
	})
})

// the positions of each move in a side, by its text
const tokens = editor => {
	const out = {};
	editor.state.doc.descendants((node, pos) => {
		if (node.marks?.some(m => m.type.name === "moveRef")) out[node.text] = { from: pos, to: pos + node.nodeSize };
	});
	return out;
};
const key = (editor, key, mods = {}) => {
	const view = editor.view;
	const event = new KeyboardEvent("keydown", { key, ...mods });
	if (!view.someProp("handleKeyDown", f => f(view, event))) {
		// what the browser would do with an unhandled Backspace: one character
		const { from } = view.state.selection;
		if (key === "Backspace") view.dispatch(view.state.tr.delete(from - 1, from));
	}
};
const select = (editor, anchor, head = anchor, pointer = false) => {
	const view = editor.view;
	const tr = view.state.tr.setSelection(TextSelection.create(view.state.doc, anchor, head));
	if (pointer) tr.setMeta("pointer", true);
	view.dispatch(tr);
};

describe("moves in the editor", () => {
	const italianLine = async () => {
		const view = await open([{ type: "chessboards", content: [boardOf(ITALIAN)] }, text("Also ")]);
		const front = view.editors[0];
		view.typeAtEnd(front, "(3...Nf6 4.Ng5)");
		return { view, front, at: tokens(front) };
	};

	it("steps over a move whole: the caret never stands inside one", async () => {
		const { view, front, at } = await italianLine();
		const move = at["3…Nf6"];
		select(front, move.from);
		select(front, move.from + 1);
		expect(front.state.selection.head).toBe(move.to);
		select(front, move.to);
		select(front, move.to - 1);
		expect(front.state.selection.head).toBe(move.from);
		select(front, move.from + 1, move.from + 1, true);
		expect(front.state.selection.head).toBe(move.from);
		// a selection takes a whole move or none of it
		select(front, move.from - 1, move.from + 2);
		expect([front.state.selection.from, front.state.selection.to]).toEqual([move.from - 1, move.to]);
		view.close();
	})

	it("Backspace and Delete take a whole move, Ctrl the whole line, and nothing is typed inside one", async () => {
		const { view, front, at } = await italianLine();
		select(front, at["4.Ng5"].to);
		key(front, "Backspace");
		expect(view.lastText(front)).toBe("Also (3…Nf6 )");
		expect(view.refs(front)).toEqual(["3…Nf6@1:5"]);
		select(front, at["3…Nf6"].from);
		key(front, "Delete");
		expect(view.lastText(front)).toBe("Also ( )");
		view.close();

		const again = await italianLine();
		select(again.front, again.at["4.Ng5"].to);
		key(again.front, "Backspace", { ctrlKey: true });
		expect(again.view.lastText(again.front)).toBe("Also ()");
		expect(again.front.view.someProp("handleTextInput", f => f(again.front.view, 1, 1, "x"))).toBeFalsy();
		again.view.close();
	})

	it("double-click selects the whole line, and Ctrl+arrows jump over it", async () => {
		const { view, front, at } = await italianLine();
		front.view.someProp("handleDoubleClick", f => f(front.view, at["4.Ng5"].from + 1, new MouseEvent("dblclick")));
		expect([front.state.selection.from, front.state.selection.to]).toEqual([at["3…Nf6"].from, at["4.Ng5"].to]);
		select(front, at["4.Ng5"].to);
		key(front, "ArrowLeft", { ctrlKey: true });
		expect(front.state.selection.head).toBe(at["3…Nf6"].from);
		key(front, "ArrowRight", { ctrlKey: true });
		expect(front.state.selection.head).toBe(at["4.Ng5"].to);
		view.close();
	})

	it("a line left reading wrong — a gap, or a Black move opening it with no number — is broken; one left reading right still plays", async () => {
		const sicilian = async () => {
			const view = await open([{ type: "chessboards", content: [boardOf(ITALIAN)] }, text("Also ")]);
			const front = view.editors[0];
			view.typeAtEnd(front, "(4.Ng5 d5 5.exd5)");
			return { view, front, at: tokens(front) };
		};
		const broken = view => [...view.target.querySelectorAll(".ProseMirror .move-ref-broken")].map(el => el.textContent);
		const gap = await sicilian();
		select(gap.front, gap.at["d5"].to);
		key(gap.front, "Backspace");
		await settle();
		expect(broken(gap.view)).toEqual(["4.Ng5", "5.exd5"]);
		gap.view.close();

		const opening = await sicilian();
		select(opening.front, opening.at["4.Ng5"].to);
		key(opening.front, "Backspace");
		await settle();
		expect(broken(opening.view)).toEqual(["d5", "5.exd5"]);
		opening.view.close();

		const white = await sicilian();
		select(white.front, white.at["4.Ng5"].from);
		key(white.front, "Delete");
		select(white.front, tokens(white.front)["d5"].from);
		key(white.front, "Delete");
		await settle();
		expect(white.view.lastText(white.front)).toBe("Also (  5.exd5)");
		expect(broken(white.view)).toEqual([]);
		white.view.close();
	})

	it("Ctrl+Backspace after a space takes the line and the space; Alt+arrows stay the browser's", async () => {
		const { view, front, at } = await italianLine();
		const after = at["4.Ng5"].to + 1;
		front.view.dispatch(front.state.tr.insertText(" ", at["4.Ng5"].to));
		select(front, after);
		const view_ = front.view;
		expect(view_.someProp("handleKeyDown", f => f(view_, new KeyboardEvent("keydown", { key: "ArrowLeft", altKey: true })))).toBeFalsy();
		key(front, "Backspace", { ctrlKey: true });
		expect(view.lastText(front)).toBe("Also ()");
		view.close();
	})

	it("takes what is left of a move partly taken out", async () => {
		const { view, front, at } = await italianLine();
		front.view.dispatch(front.state.tr.delete(at["4.Ng5"].from + 2, at["4.Ng5"].to));
		expect(view.lastText(front)).toBe("Also (3…Nf6 )");
		expect(view.refs(front)).toEqual(["3…Nf6@1:5"]);
		view.close();
	})

	it("takes out a move from inside a line, the rest still playing through it", async () => {
		const { view, front, at } = await italianLine();
		select(front, at["3…Nf6"].to);
		key(front, "Backspace");
		expect(view.refs(front)).toEqual(["4.Ng5@1:5"]);
		const ng5 = [...view.target.querySelectorAll(".ProseMirror [data-move-ref]")].find(el => el.textContent === "4.Ng5");
		expect(ng5.dataset.moves).toBe("Nf6 Ng5");
		view.close();
	})

	it("plays the line to a clicked move on its board, and marks the move the board stands on", async () => {
		const { view, front } = await italianLine();
		const nf6 = [...view.target.querySelectorAll(".ProseMirror [data-move-ref]")].find(el => el.textContent === "3…Nf6");
		front.view.someProp("handleClick", f => f(front.view, 1, { target: nf6 }));
		await settle();
		expect(editorAsides.request).toMatchObject({ board: 1, from: 5, moves: ["Nf6", "Ng5"], at: 1 });
		expect(view.target.querySelector('.board-cell .board g[data-square="f6"]')).not.toBeNull();
		expect(view.target.querySelector(".ProseMirror .move-ref-current")?.textContent).toBe("3…Nf6");
		view.close();
	})

	it("underlines a typed line that plays nowhere from the move that fails, and turns it into moves once fixed", async () => {
		const view = await open([{ type: "chessboards", content: [boardOf(ITALIAN)] }, text("Also ")]);
		const front = view.editors[0];
		view.typeAtEnd(front, "(3...Nf6 4.Nh9)");
		await settle();
		expect(view.refs(front)).toEqual([]);
		expect(view.target.querySelector(".ProseMirror .move-line-invalid")?.textContent).toBe("4.Nh9");
		// "(see below)" and the like are never flagged
		view.typeAtEnd(front, " (see below)");
		await settle();
		expect(view.target.querySelectorAll(".ProseMirror .move-line-invalid")).toHaveLength(1);
		const written = view.lastText(front);
		let block = 0;
		front.state.doc.forEach((node, pos) => { if (node.isTextblock) block = pos + 1 });
		const h9 = block + written.indexOf("h9");
		front.view.dispatch(front.state.tr.insertText("g5", h9, h9 + 2));
		await settle();
		expect(view.refs(front)).toEqual(["3…Nf6@1:5", "4.Ng5@1:5"]);
		expect(view.target.querySelector(".ProseMirror .move-line-invalid")).toBeNull();
		view.close();
	})

	it("underlines a line whose board's line no longer reaches it", async () => {
		const front = [
			{ type: "chessboards", content: [boardOf(["e4"])] },
			{ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [
				{ type: "text", text: "3…Nf6", marks: [{ type: "moveRef", attrs: { board: 1, from: 5, moves: "Nf6", at: 1 } }] }
			] }] } }
		];
		const view = await open(front);
		await settle();
		expect(view.target.querySelector(".ProseMirror .move-ref-broken")?.textContent).toBe("3…Nf6");
		// inside the move's own span, which the editor's style reads it from
		expect(view.target.querySelector(".ProseMirror .move-ref .move-ref-broken")).not.toBeNull();
		view.close();
	})
})

describe("a paste between boards", () => {
	it("is left to the boards' own paste", async () => {
		const view = await open([{ type: "chessboards", content: [boardOf(ITALIAN)] }, text("Also ")]);
		const front = view.editors[0];
		let blockId = null;
		front.state.doc.forEach(node => { if (node.type.name === "chessboardBlock") blockId = node.attrs.id });
		setBoardCaret(blockId, 1, "up");
		const slice = new Slice(Fragment.from(front.state.schema.text("(3...Nf6)")), 0, 0);
		const event = { clipboardData: { getData: type => type === "text/plain" ? "(3...Nf6)" : "" } };
		const typing = front.view.state.plugins.find(p => p.spec.props?.handlePaste && p.spec.props?.handleTextInput && p.spec.state);
		expect(typing.props.handlePaste(front.view, event, slice)).toBe(false);
		clearBoardCaret();
		view.close();
	})
})

describe("a line on the back pointing at a front board", () => {
	it("is checked again when the front's boards change, with no edit to the back", async () => {
		const view = await open([text("Front"), { type: "chessboards", content: [boardOf(ITALIAN)] }], [text("Back ")]);
		const [front, back] = view.editors;
		view.typeAtEnd(back, "(3...Nf6)");
		await settle();
		expect(view.refs(back)).toEqual(["3…Nf6@1:5"]);
		expect(view.target.querySelector(".ProseMirror .move-ref-broken")).toBeNull();
		// the front board taken out: the back's line has no board left
		let blockPos = null;
		front.state.doc.forEach((node, pos) => { if (node.type.name === "chessboardBlock") blockPos = pos });
		front.view.dispatch(front.state.tr.delete(blockPos, blockPos + front.state.doc.nodeAt(blockPos).nodeSize));
		await settle();
		expect(view.target.querySelectorAll(".ProseMirror")[1].querySelector(".move-ref-broken")?.textContent).toBe("3…Nf6");
		view.close();
	})
})

describe("rewriting a line from the Insert moves panel", () => {
	it("puts the moves in at the caret when the line it opened on is gone by Insert", async () => {
		const view = await open([{ type: "chessboards", content: [boardOf(ITALIAN)] }, text("Also ")]);
		const front = view.editors[0];
		view.typeAtEnd(front, "(3...Nf6 4.Ng5) end");
		const at = tokens(front);
		front.commands.focus();
		select(front, at["4.Ng5"].to);
		await settle();
		view.target.querySelector('[title="Insert moves from a board"]').click();
		await settle();
		// the line taken out while the panel is open
		front.view.dispatch(front.state.tr.delete(at["3…Nf6"].from, at["4.Ng5"].to));
		[...view.target.querySelectorAll(".move-dialog button")].find(b => b.textContent === "Insert").click();
		await settle();
		expect(view.lastText(front)).toContain(" end");
		expect(view.refs(front)).toEqual(["3…Nf6@1:5", "4.Ng5@1:5"]);
		view.close();
	})

	it("opens on the board's end when a broken line starts past it", async () => {
		const front = [
			{ type: "chessboards", content: [boardOf(["e4"])] },
			{ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [
				{ type: "text", text: "3…Nf6", marks: [{ type: "moveRef", attrs: { board: 1, from: 5, moves: "Nf6", at: 1 } }] }
			] }] } }
		];
		const view = await open(front);
		const editor = view.editors[0];
		editor.commands.focus();
		select(editor, tokens(editor)["3…Nf6"].to);
		await settle();
		view.target.querySelector('[title="Insert moves from a board"]').click();
		await settle();
		const after = [...view.target.querySelectorAll(".move-dialog label")].find(l => l.textContent.trim().startsWith("After")).querySelector("select");
		expect(after.selectedIndex).toBe(0);
		view.close();
	})

	it("opens on the line at the caret and puts the new one in its place", async () => {
		const view = await open([{ type: "chessboards", content: [boardOf(ITALIAN)] }, text("Also ")]);
		const front = view.editors[0];
		view.typeAtEnd(front, "(3...Nf6 4.Ng5)");
		const at = tokens(front);
		front.commands.focus();
		select(front, at["4.Ng5"].to);
		await settle();
		view.target.querySelector('[title="Insert moves from a board"]').click();
		await settle();
		const field = view.target.querySelector('.move-dialog input[aria-label="Moves"]');
		expect(field.value).toBe("Nf6 Ng5");
		expect(view.target.querySelector(".move-dialog .note").textContent.trim()).toBe("3…Nf6 4.Ng5");
		field.value = "Nf6 d3";
		field.dispatchEvent(new Event("input", { bubbles: true }));
		await settle();
		[...view.target.querySelectorAll(".move-dialog button")].find(b => b.textContent === "Insert").click();
		await settle();
		expect(view.refs(front)).toEqual(["3…Nf6@1:5", "4.d3@1:5"]);
		expect(view.lastText(front)).toBe("Also (3…Nf6 4.d3)");
		view.close();
	})
})
