import { describe, it, expect, beforeAll, vi } from "vitest"
import { mount, unmount, tick } from "svelte"

vi.mock("$app/forms", () => ({ enhance: () => ({ destroy() {} }) }));
vi.mock("$app/navigation", () => ({ beforeNavigate: () => {} }));
vi.mock("$app/environment", () => ({ browser: true }));

const { default: CardBlockEdit } = await import("./CardBlockEdit.svelte");

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const text = words => ({ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] } });
const boardOf = (moves, fen = START) => ({ fen, moves, annotations: {}, orientation: "w" });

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

const open = async (boards, { editFirst = false } = {}) => {
	const target = document.createElement("div");
	document.body.append(target);
	const app = mount(CardBlockEdit, { target, props: { card: { front: [text("Front"), { type: "chessboards", content: boards }], back: [text("Back")] }, onSave: async () => {}, onCancel: () => {} } });
	await settle();
	if (editFirst) {
		target.querySelector(".edit-btn").click();
		await settle();
	}
	target.querySelector('[title="Insert moves from a board"]').click();
	await settle();
	// the caret stands after the boards, so the panel opens on the last of
	// them; these walk through board 1
	const select = [...target.querySelectorAll(".move-dialog label")].find(label => label.textContent.trim().startsWith("Board"))?.querySelector("select");
	if (select && select.selectedOptions[0].textContent !== "1") {
		select.value = [...select.options].find(o => o.textContent === "1").value;
		select.dispatchEvent(new Event("change", { bubbles: true }));
		await settle();
	}
	const cells = () => [...target.querySelectorAll(".board-cell")];
	return {
		target,
		cells,
		line: () => target.querySelector(".move-dialog .line").textContent.trim(),
		button: label => [...target.querySelectorAll(".move-dialog button")].find(b => b.textContent === label),
		recording: () => cells().map(cell => !!cell.querySelector(".board.move-recording")),
		pieceOn: (i, square) => !!cells()[i].querySelector(`.board g[data-square="${square}"]`),
		// a move made the way a mouse makes it: press the piece, let go, press
		// the square it goes to
		play: async (i, from, to) => {
			for (const square of [from, to]) {
				const rect = cells()[i].querySelector(`.board rect[data-square="${square}"]`);
				rect.dispatchEvent(new MouseEvent("mousedown", { button: 0, bubbles: true, cancelable: true, clientX: 1, clientY: 1 }));
				rect.dispatchEvent(new MouseEvent("mouseup", { button: 0, bubbles: true, clientX: 1, clientY: 1 }));
				await settle();
			}
			// the board slides the piece there before it stands
			await new Promise(resolve => setTimeout(resolve, 500));
		},
		close: () => { unmount(app); target.remove(); }
	};
}

// The card's front holds both boards in one block, and the caret stands
// after it, so the text's default board is 2: board 1's lines are written
// with its number.
describe("recording moves on the board", () => {
	it("frames the board the moves are for, and writes nothing until one is played", async () => {
		const view = await open([boardOf(["e4", "e5"]), boardOf([])]);
		expect(view.recording()).toEqual([true, false]);
		expect(view.line()).toBe("Play the moves on the board, from where the line starts");
		expect(view.button("Insert").disabled).toBe(true);
		view.close();
	})

	it("writes the moves played on the board as the line will read, off the end of the board's line", async () => {
		const view = await open([boardOf(["e4", "e5"]), boardOf([])]);
		await view.play(0, "g1", "f3");
		expect(view.line()).toBe("{1 2.Nf3}");
		await view.play(0, "b8", "c6");
		expect(view.line()).toBe("{1 2.Nf3 Nc6}");
		expect(view.pieceOn(0, "c6")).toBe(true);
		view.close();
	})

	it("starts the line where the board was stepped back to on its own line", async () => {
		const view = await open([boardOf(["e4", "e5"]), boardOf([])]);
		view.cells()[0].querySelector('[aria-label="Previous move"]').click();
		await settle();
		await view.play(0, "c7", "c5");
		expect(view.line()).toBe("{1 1...c5}");
		await view.play(0, "g1", "f3");
		expect(view.line()).toBe("{1 1...c5 2.Nf3}");
		view.close();
	})

	it("lifts the piece, not the board, when a piece is pressed and dragged", async () => {
		const view = await open([boardOf(["e4", "e5"]), boardOf([])]);
		const rect = view.cells()[0].querySelector('.board rect[data-square="g1"]');
		rect.dispatchEvent(new MouseEvent("mousedown", { button: 0, bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
		window.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }));
		await settle();
		expect(document.getElementById("dnd-action-dragged-el")).toBeNull();
		window.dispatchEvent(new MouseEvent("mouseup", { button: 0, bubbles: true, clientX: 40, clientY: 40 }));
		await settle();
		view.close();
	})

	it("puts a move played on a board stepped back in place of the moves after it; Take back takes the last off", async () => {
		const view = await open([boardOf(["e4", "e5"]), boardOf([])]);
		await view.play(0, "g1", "f3");
		await view.play(0, "b8", "c6");
		await view.play(0, "f1", "b5");
		const back = view.cells()[0].querySelector('[aria-label="Previous move"]');
		back.click();
		await settle();
		await view.play(0, "f1", "c4");
		expect(view.line()).toBe("{1 2.Nf3 Nc6 3.Bc4}");
		view.button("Take back").click();
		await settle();
		expect(view.line()).toBe("{1 2.Nf3 Nc6}");
		expect(view.pieceOn(0, "c4")).toBe(false);
		expect(view.pieceOn(0, "c6")).toBe(true);
		view.close();
	})

	it("asks a pawn on the last rank for its piece", async () => {
		const view = await open([boardOf([], "4k3/1P6/8/8/8/8/8/4K3 w - - 0 1")]);
		await view.play(0, "b7", "b8");
		view.cells()[0].querySelector('.board rect.promotion-dialog-button[data-piece="wn"]')
			.dispatchEvent(new MouseEvent("pointerdown", { button: 0, bubbles: true }));
		await settle();
		expect(view.line()).toBe("{1.b8=N}");
		view.close();
	})

	it("moves to another board when it is clicked, starting afresh there, the board before back on its own line", async () => {
		const view = await open([boardOf(["e4", "e5"]), boardOf([])]);
		await view.play(0, "g1", "f3");
		view.cells()[1].click();
		await settle();
		expect(view.target.querySelector(".move-dialog select").selectedOptions[0].textContent).toBe("2");
		expect(view.recording()).toEqual([false, true]);
		expect(view.pieceOn(0, "f3")).toBe(false);
		await view.play(1, "g1", "f3");
		expect(view.line()).toBe("{1.Nf3}");
		view.close();
	})

	it("says so when the board is open in its editor, and records once it is closed", async () => {
		const view = await open([boardOf(["e4", "e5"])], { editFirst: true });
		expect(view.line()).toBe("Board 1 is open in its editor: close it to play the moves on it");
		[...view.target.querySelectorAll(".board-cell button")].find(b => b.textContent.trim() === "Cancel").click();
		await settle();
		expect(view.recording()).toEqual([true]);
		expect(view.line()).toBe("Play the moves on the board, from where the line starts");
		view.close();
	})

	it("lets the board go when the panel closes, its line as it was", async () => {
		const view = await open([boardOf(["e4", "e5"]), boardOf([])]);
		await view.play(0, "g1", "f3");
		view.button("Cancel").click();
		await settle();
		expect(view.recording()).toEqual([false, false]);
		expect(view.pieceOn(0, "f3")).toBe(false);
		view.close();
	})

	it("castles with the king put on its rook, on a board set up with rights it cannot have", async () => {
		const view = await open([boardOf([], "r3k3/8/8/8/8/8/8/4K2R w KQq - 0 1")]);
		await view.play(0, "e1", "h1");
		expect(view.line()).toBe("{1.O-O}");
		view.close();
	})
})
