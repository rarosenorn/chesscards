import { describe, it, expect, beforeAll, vi } from "vitest"
import { mount, unmount, tick } from "svelte"
import { undo } from "@tiptap/pm/history"
import { Slice, Fragment } from "@tiptap/pm/model"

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
		view.paste(front, "Black can also play (3...Nf6 4.d3) or (3...Be7).");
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
