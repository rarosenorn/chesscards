import { describe, it, expect, beforeAll } from "vitest"
import { mount, unmount, tick } from "svelte"
import FlashcardBrowse from "./FlashcardBrowse.svelte"
import MoveRefDialog from "./MoveRefDialog.svelte"
import { parseAside, moveRefContent } from "$lib/tiptap-move-ref.js"
import { replayMoves } from "$lib/board-utils.js"
import { reactiveCard, reactiveProps } from "./move-ref-click.svelte.js"
import { moveRecording } from "$lib/move-recording.svelte.js"

// A move written in a card's text plays it on the board it names — the whole
// path, from the click on the rendered token to the pieces on the board.

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

// cm-chessboard draws with SVG transforms, which jsdom does not implement
const installSvgStubs = () => {
	const lists = new WeakMap();
	SVGSVGElement.prototype.createSVGTransform ??= () => ({
		setTranslate(x, y) { this.x = x; this.y = y },
		setScale() {}, setRotate() {}
	});
	if (!Object.getOwnPropertyDescriptor(SVGElement.prototype, "transform")) {
		Object.defineProperty(SVGElement.prototype, "transform", {
			get() {
				if (!lists.has(this)) {
					const items = [];
					lists.set(this, { baseVal: {
						get numberOfItems() { return items.length },
						appendItem: t => (items.push(t), t),
						removeItem: i => items.splice(i, 1)[0],
						getItem: i => items[i],
						clear: () => { items.length = 0 }
					} });
				}
				return lists.get(this);
			}
		});
	}
}

// A step is animated (that is what a step is), so the pieces land on their
// new squares over the board's animation rather than in the same frame; a
// click in the text or the move line is a jump, and lands at once.
const settle = () => new Promise(resolve => setTimeout(resolve, 450));

// what the board is showing, as "piece+square" pairs
const pieces = root => [...root.querySelectorAll("[data-square]")]
	.filter(el => el.dataset.piece)
	.map(el => el.dataset.piece + el.dataset.square)
	.sort().join(" ");

const boardOf = moves => ({ fen: START, moves, annotations: {}, solutionFrom: null, solutionAnnotations: {}, orientation: "w" });

const cardWith = (aside, boardMoves) => ({
	id: "card",
	front: [
		{ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: aside }] } },
		{ type: "chessboards", content: [boardOf(boardMoves)] }
	],
	back: []
});

describe("a move written in a card's text", () => {
	beforeAll(() => {
		globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
		globalThis.AudioContext = class { constructor() { this.state = "running" } createBufferSource() { return { connect() {}, start() {} } } };
		installSvgStubs();
	});

	const mountCard = card => {
		const target = document.createElement("div");
		document.body.appendChild(target);
		const props = reactiveCard(card);
		const app = mount(FlashcardBrowse, { target, props });
		return { target, app };
	}

	it("plays its aside on the board it names, stopping on the move clicked", async () => {
		// the board's line is 1.e4 e5 2.Nf3; the text writes 2...Nc6 3.Bb5
		const branchFen = replayMoves({ fen: START, moves: ["e4", "e5", "Nf3"] }).fens.at(-1);
		const parsed = parseAside(branchFen, "Nc6 Bb5");
		const content = moveRefContent({ board: 1, from: 3, moves: parsed.moves, infos: parsed.infos });
		const { target, app } = mountCard(cardWith(content, ["e4", "e5", "Nf3"]));
		await tick();

		// the card opens at the start of its own line, not on the aside
		expect(pieces(target)).toBe(pieces_of(START));

		const tokens = [...target.querySelectorAll("[data-move-ref]")];
		expect(tokens.map(el => el.textContent)).toEqual(["2…Nc6", "3.Bb5"]);

		// clicking the first move of the aside plays exactly that move
		tokens[0].click();
		await tick();
		expect(pieces(target)).toBe(pieces_of(replayMoves({ fen: START, moves: ["e4", "e5", "Nf3", "Nc6"] }).fens.at(-1)));

		// and the second plays the aside up to it
		tokens[1].click();
		await tick();
		expect(pieces(target)).toBe(pieces_of(replayMoves({ fen: START, moves: ["e4", "e5", "Nf3", "Nc6", "Bb5"] }).fens.at(-1)));

		// the aside stays out of the board's own move line — the text is where
		// it reads — and the move the board stands on is marked there instead
		expect(target.querySelector(".move-line").textContent).not.toContain("Bb5");
		expect(tokens.map(el => el.classList.contains("current"))).toEqual([false, true]);
		tokens[0].click();
		await tick();
		expect(tokens.map(el => el.classList.contains("current"))).toEqual([true, false]);

		unmount(app);
	});

	it("leaves the board's own moves as they are, none marked, while on an alt line; the arrows walk the alt line and a board move brings it back", async () => {
		const branchFen = replayMoves({ fen: START, moves: ["e4", "e5", "Nf3"] }).fens.at(-1);
		const parsed = parseAside(branchFen, "Nc6 Bb5");
		const content = moveRefContent({ board: 1, from: 3, moves: parsed.moves, infos: parsed.infos });
		const { target, app } = mountCard(cardWith(content, ["e4", "e5", "Nf3"]));
		await tick();
		const line = () => target.querySelector(".move-line");
		const tokens = [...target.querySelectorAll("[data-move-ref]")];
		const marked = () => line().querySelector(".move-btn.current");

		tokens[1].click();
		await tick();
		expect(marked()).toBeNull();

		// the back arrow steps the alt line, and stops at its start
		const back = line().querySelector('[aria-label="Previous move"]');
		back.click();
		await tick();
		expect(tokens.map(el => el.classList.contains("current"))).toEqual([true, false]);
		back.click();
		await tick();
		expect(back.disabled).toBe(true);
		expect(marked()).toBeNull();

		// a move of the board's own line takes it back there
		[...line().querySelectorAll(".move-btn")].find(b => b.textContent === "e5").click();
		await tick();
		expect(marked().textContent).toBe("e5");
		const onLine = pieces_of(replayMoves({ fen: START, moves: ["e4", "e5"] }).fens.at(-1));
		for (let i = 0; i < 40 && pieces(target) !== onLine; i++) await new Promise(resolve => setTimeout(resolve, 50));
		expect(pieces(target)).toBe(onLine);

		unmount(app);
	});

	it("reads a bolded line as one line, its unnumbered Black moves and all", async () => {
		const branchFen = replayMoves({ fen: START, moves: ["e4", "e5", "Nf3"] }).fens.at(-1);
		const parsed = parseAside(branchFen, "Nc6 Bb5 a6");
		const content = moveRefContent({ board: 1, from: 3, moves: parsed.moves, infos: parsed.infos })
			.map(node => node.marks ? { ...node, marks: [{ type: "bold" }, ...node.marks] } : node);
		const { target, app } = mountCard(cardWith(content, ["e4", "e5", "Nf3"]));
		await tick();
		const tokens = [...target.querySelectorAll("[data-move-ref]")];
		expect(tokens.map(el => el.textContent)).toEqual(["2…Nc6", "3.Bb5", "a6"]);
		unmount(app);
	});

	it("plays a line written in braces: its moves shown blue, the braces gone", async () => {
		const content = [{ type: "text", text: "Black can try {2...Nc6 3.Bb5 a6}." }];
		const { target, app } = mountCard(cardWith(content, ["e4", "e5", "Nf3"]));
		await tick();
		const tokens = [...target.querySelectorAll("[data-move-ref]")];
		expect(tokens.map(el => el.textContent)).toEqual(["2…Nc6", "3.Bb5", "a6"]);
		expect(target.querySelector(".text-block").textContent).toBe("Black can try 2…Nc6 3.Bb5 a6.");
		tokens[1].click();
		await tick();
		expect(pieces(target)).toBe(pieces_of(replayMoves({ fen: START, moves: ["e4", "e5", "Nf3", "Nc6", "Bb5"] }).fens.at(-1)));
		unmount(app);
	});

	it("plays the same line written twice side by side, from either", async () => {
		const content = [{ type: "text", text: "{2...Nc6} {2...Nc6}" }];
		const { target, app } = mountCard(cardWith(content, ["e4", "e5", "Nf3"]));
		await tick();
		const tokens = [...target.querySelectorAll("[data-move-ref]")];
		expect(tokens).toHaveLength(2);
		tokens[1].click();
		await tick();
		expect(pieces(target)).toBe(pieces_of(replayMoves({ fen: START, moves: ["e4", "e5", "Nf3", "Nc6"] }).fens.at(-1)));
		unmount(app);
	});

	it("marks the move the board stands on in the back's text too, once the back is shown", async () => {
		const para = words => ({ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] } });
		const card = {
			id: "card",
			front: [para("Front {2...Nc6 3.Bb5}"), { type: "chessboards", content: [boardOf(["e4", "e5", "Nf3"])] }],
			back: [para("Back {2...Nc6 3.Bb5}")]
		};
		const target = document.createElement("div");
		document.body.appendChild(target);
		const props = reactiveProps({ card, hidden: true });
		const app = mount(FlashcardBrowse, { target, props });
		await tick();
		target.querySelectorAll("[data-move-ref]")[1].click();
		await tick();
		await tick();
		props.hidden = false;
		await tick();
		await tick();
		const current = [...target.querySelectorAll("[data-move-ref].current")].map(el => el.closest(".text-block").textContent);
		expect(current).toEqual(["Front 2…Nc6 3.Bb5", "Back 2…Nc6 3.Bb5"]);
		unmount(app);
	});

	it("shows a line that does not play as it was written, braces and all", async () => {
		const content = [{ type: "text", text: "Not {2...Nc6 3.Bb9} here" }];
		const { target, app } = mountCard(cardWith(content, ["e4", "e5", "Nf3"]));
		await tick();
		expect(target.querySelector("[data-move-ref]")).toBeNull();
		expect(target.querySelector(".text-block").textContent).toBe("Not {2...Nc6 3.Bb9} here");
		unmount(app);
	});

	it("hands the board the keyboard, so the arrows walk back out of it", async () => {
		const branchFen = replayMoves({ fen: START, moves: ["e4", "e5", "Nf3"] }).fens.at(-1);
		const parsed = parseAside(branchFen, "Nc6 Bb5");
		const content = moveRefContent({ board: 1, from: 3, moves: parsed.moves, infos: parsed.infos });
		const { target, app } = mountCard(cardWith(content, ["e4", "e5", "Nf3"]));
		await tick();

		target.querySelectorAll("[data-move-ref]")[1].click();
		await tick();
		const wrapper = target.querySelector(".board-wrapper");
		expect(document.activeElement).toBe(wrapper);

		wrapper.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
		await settle();
		expect(pieces(target)).toBe(pieces_of(replayMoves({ fen: START, moves: ["e4", "e5", "Nf3", "Nc6"] }).fens.at(-1)));

		unmount(app);
	});

	it("hands a board with no moves of its own the keyboard too, from the first click", async () => {
		const parsed = parseAside(START, "e4 d6 d4");
		const content = moveRefContent({ board: 1, from: 0, moves: parsed.moves, infos: parsed.infos });
		const { target, app } = mountCard(cardWith(content, []));
		await tick();

		target.querySelectorAll("[data-move-ref]")[0].click();
		await tick();
		const wrapper = target.querySelector(".board-wrapper");
		expect(document.activeElement).toBe(wrapper);

		wrapper.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
		await settle();
		expect(pieces(target)).toBe(pieces_of(replayMoves({ fen: START, moves: ["e4", "d6"] }).fens.at(-1)));

		unmount(app);
	});

	it("opens the text's first line on Shift+→ with no line followed, on a board with no moves of its own", async () => {
		const parsed = parseAside(START, "e4 d6");
		const content = moveRefContent({ board: 1, from: 0, moves: parsed.moves, infos: parsed.infos });
		const { target, app } = mountCard(cardWith(content, []));
		await tick();

		const wrapper = target.querySelector(".board-wrapper");
		expect(wrapper.tabIndex).toBe(0);
		wrapper.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", shiftKey: true, bubbles: true }));
		await settle();
		expect(pieces(target)).toBe(pieces_of(replayMoves({ fen: START, moves: ["e4"] }).fens.at(-1)));

		unmount(app);
	});

	it("goes from a lone line back to the board on Shift+arrows, and to where the line was left, on a board with no moves of its own", async () => {
		const parsed = parseAside(START, "e4 d6 d4");
		const content = moveRefContent({ board: 1, from: 0, moves: parsed.moves, infos: parsed.infos });
		const { target, app } = mountCard(cardWith(content, []));
		await tick();

		target.querySelectorAll("[data-move-ref]")[2].click();
		await tick();
		const wrapper = target.querySelector(".board-wrapper");
		const afterD4 = pieces_of(replayMoves({ fen: START, moves: ["e4", "d6", "d4"] }).fens.at(-1));
		for (const key of ["ArrowRight", "ArrowLeft"]) {
			for (const shown of [pieces_of(START), afterD4]) {
				wrapper.dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey: true, bubbles: true }));
				await settle();
				expect(pieces(target)).toBe(shown);
			}
		}

		unmount(app);
	});

	it("takes Shift+→ with nothing focused on a board with no moves of its own, its line written in braces", async () => {
		const { target, app } = mountCard(cardWith([{ type: "text", text: "Try {1.e4 d6}" }], []));
		await tick();
		document.activeElement?.blur();
		window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", shiftKey: true, bubbles: true }));
		await settle();
		expect(pieces(target)).toBe(pieces_of(replayMoves({ fen: START, moves: ["e4"] }).fens.at(-1)));
		unmount(app);
	});

	it("opens a line on Shift+arrows where it was left, its start included, and on its first move the first time", async () => {
		const { target, app } = mountCard(cardWith([{ type: "text", text: "{2...Nc6 3.Bb5} or {2...d6 3.d4}" }], ["e4", "e5", "Nf3"]));
		await tick();
		const wrapper = target.querySelector(".board-wrapper");
		const key = async (key, shiftKey = false) => {
			wrapper.dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey, bubbles: true }));
			await settle();
		}
		const after = moves => pieces_of(replayMoves({ fen: START, moves: ["e4", "e5", "Nf3", ...moves] }).fens.at(-1));

		await key("ArrowRight", true);
		expect(pieces(target)).toBe(after(["Nc6"]));
		await key("ArrowRight");
		await key("ArrowRight", true);
		expect(pieces(target)).toBe(after(["d6"]));
		await key("ArrowLeft", true);
		expect(pieces(target)).toBe(after(["Nc6", "Bb5"]));

		await key("ArrowUp");
		expect(pieces(target)).toBe(after([]));
		await key("ArrowRight", true);
		await key("ArrowLeft", true);
		expect(pieces(target)).toBe(after([]));

		unmount(app);
	});

	it("goes round by the board itself to where the other line was left on a board with no moves of its own", async () => {
		const { target, app } = mountCard(cardWith([{ type: "text", text: "{1.e4 e5 2.Nf3} or {1.d4 d5}" }], []));
		await tick();
		const wrapper = target.querySelector(".board-wrapper");
		const key = async (key, shiftKey = false) => {
			wrapper.dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey, bubbles: true }));
			await settle();
		}
		const after = moves => pieces_of(replayMoves({ fen: START, moves }).fens.at(-1));

		await key("ArrowRight", true);
		await key("ArrowDown");
		expect(pieces(target)).toBe(after(["e4", "e5", "Nf3"]));
		await key("ArrowRight", true);
		expect(pieces(target)).toBe(after(["d4"]));
		await key("ArrowRight", true);
		expect(pieces(target)).toBe(after([]));
		await key("ArrowRight", true);
		expect(pieces(target)).toBe(after(["e4", "e5", "Nf3"]));

		unmount(app);
	});

	it("shows the step buttons on a board with only lines in the text, greyed out on the board itself, and none with no line either", async () => {
		const view = mountCard(cardWith([{ type: "text", text: "Try {1.e4 d6}" }], []));
		await tick();
		const steps = () => [...view.target.querySelectorAll(".move-line .step-btn")].map(button => button.disabled);
		const shift = async key => { view.target.querySelector(".board-wrapper").dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey: true, bubbles: true })); await settle(); };
		expect(steps()).toEqual([true, true]);
		await shift("ArrowRight");
		expect(steps()).toEqual([false, false]);
		await shift("ArrowRight");
		expect(steps()).toEqual([true, true]);
		unmount(view.app);

		const bare = mountCard(cardWith([{ type: "text", text: "White to move" }], []));
		await tick();
		expect(bare.target.querySelector(".move-line")).toBeNull();
		unmount(bare.app);
	});

	it("steps back to the position its first move is played in, and no further", async () => {
		const branchFen = replayMoves({ fen: START, moves: ["e4", "e5", "Nf3"] }).fens.at(-1);
		const parsed = parseAside(branchFen, "Nc6 Bb5");
		const content = moveRefContent({ board: 1, from: 3, moves: parsed.moves, infos: parsed.infos });
		const { target, app } = mountCard(cardWith(content, ["e4", "e5", "Nf3"]));
		await tick();

		const tokens = [...target.querySelectorAll("[data-move-ref]")];
		tokens[1].click();
		await settle();
		const back = target.querySelector('[aria-label="Previous move"]');
		const forward = target.querySelector('[aria-label="Next move"]');
		// the squares of the move the board stands on, tinted
		const tinted = () => [...target.querySelectorAll(".marker-last-move")]
			.map(el => el.closest("[data-square]").getAttribute("data-square")).sort().join(" ");

		// the aside's end is the end of the road forwards
		expect(forward.disabled).toBe(true);
		// a later move of it is not tinted, as a later move of the line is not
		expect(tinted()).toBe("");

		back.click();          // 3.Bb5 unmade
		await settle();
		// the mark in the text follows the board through the aside
		expect(tokens.map(el => el.classList.contains("current"))).toEqual([true, false]);
		// its first move shows on the board as the move a board opens on does
		expect(tinted()).toBe("b8 c6");
		expect(back.disabled).toBe(false);

		back.click();          // 2...Nc6 unmade: the aside's own start position
		await settle();
		expect(pieces(target)).toBe(pieces_of(branchFen));
		// no move reached it that the aside can mark, as with a board's start:
		// nothing in the text, nothing in the board's move line, nothing tinted
		expect(tokens.map(el => el.classList.contains("current"))).toEqual([false, false]);
		expect(target.querySelector(".move-line .move-btn.current")).toBe(null);
		expect(tinted()).toBe("");
		// and that is the start of the road backwards
		expect(back.disabled).toBe(true);

		forward.click();       // 2...Nc6 played again, still in the aside
		await settle();
		expect(tokens.map(el => el.classList.contains("current"))).toEqual([true, false]);
		expect(tinted()).toBe("b8 c6");
		unmount(app);
	});

	it("writes no move for the position it branches at", async () => {
		const line = ["e4", "e5", "Nf3"];
		const parsed = parseAside(START, "1.e4 e5 2.Nf3 Nc6 3.Bb5");
		const content = moveRefContent({ board: 1, from: 0, moves: parsed.moves, infos: parsed.infos, line });
		const { target, app } = mountCard(cardWith(content, line));
		await tick();

		const tokens = [...target.querySelectorAll("[data-move-ref]")];
		expect(tokens.map(el => el.textContent)).toEqual(["Nc6", "3.Bb5"]);
		unmount(app);
	});
});

// the pieces a FEN puts on the board, in the same shape as pieces()
const pieces_of = fen => {
	const [placement] = fen.split(" ");
	const out = [];
	placement.split("/").forEach((rank, r) => {
		let file = 0;
		for (const ch of rank) {
			if (ch >= "1" && ch <= "8") { file += Number(ch); continue }
			const square = "abcdefgh"[file] + (8 - r);
			const color = ch === ch.toUpperCase() ? "w" : "b";
			out.push(color + ch.toLowerCase() + square);
			file += 1;
		}
	});
	return out.sort().join(" ");
}

describe("writing one", () => {
	const openDialog = () => {
		const target = document.createElement("div");
		document.body.appendChild(target);
		let inserted = null;
		const app = mount(MoveRefDialog, {
			target,
			props: {
				boards: [{ id: "b1", number: 1, fen: START, moves: ["e4", "e5", "Nf3"] }],
				fallback: 1,
				onInsert: content => inserted = content,
				onClose: () => {}
			}
		});
		const button = label => [...target.querySelectorAll("button")].find(b => b.textContent === label);
		return { target, app, button, line: () => target.querySelector(".line").textContent.trim(), read: () => inserted };
	}

	it("hangs the moves off the end of the board's line by default, and shows the line as the text will have it", async () => {
		const { app, button, line, read } = openDialog();
		await tick();
		expect(button("Insert").disabled).toBe(true);
		expect(moveRecording.from).toBe(3);
		moveRecording.onMove("Nc6", { from: 3, ply: 0 });
		moveRecording.onMove("Bb5", { from: 3, ply: 1 });
		await tick();
		expect(line()).toBe("{2...Nc6 3.Bb5}");
		button("Insert").click();
		expect(read()).toBe("{2...Nc6 3.Bb5}");
		unmount(app);
	});

	it("starts where its first move is played on the board's own line", async () => {
		const { app, line } = openDialog();
		moveRecording.onMove("c5", { from: 1, ply: 0 });
		moveRecording.onMove("Nf3", { from: 1, ply: 1 });
		await tick();
		expect(line()).toBe("{1...c5 2.Nf3}");
		expect(moveRecording.from).toBe(1);
		moveRecording.onMove("d6", { from: 3, ply: 0 });
		await tick();
		expect(line()).toBe("{2...d6}");
		unmount(app);
	});

	it("puts a move played back in the line in place of the rest, and Take back takes the last one off", async () => {
		const { app, button, line } = openDialog();
		for (const [i, san] of ["Nc6", "Bb5", "a6"].entries()) moveRecording.onMove(san, { from: 3, ply: i });
		moveRecording.onMove("Bc4", { from: 3, ply: 1 });
		await tick();
		expect(line()).toBe("{2...Nc6 3.Bc4}");
		button("Take back").click();
		await tick();
		expect(line()).toBe("{2...Nc6}");
		button("Take back").click();
		await tick();
		expect(button("Take back").disabled).toBe(true);
		expect(line()).toBe("Play the moves on the board, from where the line starts");
		unmount(app);
	});
});
