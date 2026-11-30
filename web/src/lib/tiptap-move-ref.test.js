import { describe, it, expect } from "vitest"
import { parseAside, moveRefContent, parseMoveRef, readsAsLine, moveRefLines } from "./tiptap-move-ref.js"
import { ttGenerateHTML, ttGenerateText } from "./tiptap-utility.js"
import { replayMoves } from "./board-utils.js"
import { docToSideBlocks } from "./card-utils.js"

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const after = moves => replayMoves({ fen: START, moves }).fens.at(-1);

describe("parseAside", () => {
	it("takes moves with or without their numbers", () => {
		const fen = after(["e4", "e5", "Nf3"]);
		expect(parseAside(fen, "3...Nc6 4.Bb5").moves).toEqual(["Nc6", "Bb5"]);
		expect(parseAside(fen, "Nc6 Bb5").moves).toEqual(["Nc6", "Bb5"]);
	});

	it("numbers each move from where the aside branches", () => {
		const fen = after(["e4", "e5", "Nf3"]);
		expect(parseAside(fen, "Nc6 Bb5").infos).toEqual([
			{ san: "Nc6", color: "b", number: 2 },
			{ san: "Bb5", color: "w", number: 3 }
		]);
	});

	it("names the first move that does not play", () => {
		const parsed = parseAside(START, "e4 e5 Qh9");
		expect(parsed.error).toBe("Qh9");
		expect(parsed.moves).toEqual(["e4", "e5"]);
	});

	it("is empty, and not an error, for empty text", () => {
		expect(parseAside(START, "  ")).toEqual({ moves: [], infos: [], error: null });
	});

	it("plays both sides on a board set up from the start, its castling rights left behind", () => {
		const board = { fen: "K7/1R6/6k1/7p/8/8/8/8 w KQ - 0 1", moves: ["b7-b5", "h5-h4", "a8-a7"] };
		const fen = replayMoves(board).fens[1];
		expect(parseAside(fen, "Kh7 Kb7")).toMatchObject({ moves: ["Kh7", "Kb7"], error: null });
		expect(parseAside(fen, "Kg7 Rxh5").moves).toEqual(["Kg7", "Rxh5"]);
		expect(replayMoves({ ...board, moves: ["Rb5", "h4", "Ka7"] }).moveInfos.map(info => info.san)).toEqual(["Rb5", "h4", "Ka7"]);
	});
});

describe("a written aside", () => {
	const parsed = parseAside(after(["e4", "e5", "Nf3"]), "Nc6 Bb5 a6");
	const content = moveRefContent({ board: 2, from: 3, moves: parsed.moves, infos: parsed.infos });

	// "2…Nc6 3.Bb5 a6": only the move that opens the aside carries a number
	// of its own, as a line reads anywhere else
	it("is one clickable token per move, spaced as text", () => {
		expect(content.map(node => node.text)).toEqual(["2…Nc6", " ", "3.Bb5", " ", "a6"]);
	});

	it("carries the same branch on every token, each at its own move", () => {
		const marks = content.filter(node => node.marks).map(node => node.marks[0].attrs);
		expect(marks.map(attrs => attrs.at)).toEqual([1, 2, 3]);
		expect(new Set(marks.map(attrs => `${attrs.board}/${attrs.from}/${attrs.moves}`)))
			.toEqual(new Set(["2/3/Nc6 Bb5 a6"]));
	});

	it("renders on the card as spans a click can read back", () => {
		const html = ttGenerateHTML({ type: "doc", content: [{ type: "paragraph", content }] });
		const doc = new DOMParser().parseFromString(html, "text/html");
		const tokens = [...doc.querySelectorAll("[data-move-ref]")];
		expect(tokens.map(el => el.textContent)).toEqual(["2…Nc6", "3.Bb5", "a6"]);
		expect(parseMoveRef(tokens[1])).toEqual({ board: 2, from: 3, moves: ["Nc6", "Bb5", "a6"], at: 2 });
	});
});

// the marks ride inside the text block's own JSON, so a card carries its
// asides through storage without the stored format knowing about them
describe("a card holding one", () => {
	const parsed = parseAside(after(["e4"]), "c5 Nf3");
	const content = moveRefContent({ board: 1, from: 1, moves: parsed.moves, infos: parsed.infos });
	const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Or " }, ...content] }] };

	it("stores the moves with the text they were written in", () => {
		const [block] = docToSideBlocks(doc);
		expect(block.type).toBe("text");
		const marks = block.content.content[0].content.filter(node => node.marks).map(node => node.marks[0]);
		expect(marks.map(mark => mark.attrs.at)).toEqual([1, 2]);
		expect(marks[0].type).toBe("moveRef");
	});

	it("reads as the sentence it is", () => {
		expect(ttGenerateText(doc)).toBe("Or 1…c5 2.Nf3");
	});
});

// a line written out in the text is half the board's own and half an aside
describe("moves that follow the board's own line", () => {
	const line = ["e4", "e5", "Nf3"];
	const parsed = parseAside(START, "1.e4 e5 2.Nf3 Nc6 3.Bb5");
	const nodes = moveRefContent({ board: 1, from: 0, moves: parsed.moves, infos: parsed.infos, line })
		.filter(node => node.text.trim());

	it("are written as prose: the board plays them, and its move line names them", () => {
		expect(nodes.slice(0, 3).map(node => [node.text, !!node.marks]))
			.toEqual([["1.e4", false], ["e5", false], ["2.Nf3", false]]);
	});

	it("and only what leaves the line is a move you can play", () => {
		expect(nodes.slice(3).map(node => node.marks[0].attrs)).toEqual([
			{ board: 1, from: 3, moves: "Nc6 Bb5", at: 1 },
			{ board: 1, from: 3, moves: "Nc6 Bb5", at: 2 }
		]);
	});
});

// prose that talks about a position the answer's own move reaches: the move is
// played, but the sentence does not write it out
describe("an aside with a lead-in", () => {
	const parsed = parseAside(after(["e4", "e5", "Nf3", "Nf6"]), "Nc3 Nc6 d4");
	const content = moveRefContent({
		board: 1, from: 4, moves: parsed.moves, infos: parsed.infos, line: [], hidden: 1
	});

	it("writes only the moves past the lead-in, numbering from the first of them", () => {
		expect(content.map(node => node.text)).toEqual(["3…Nc6", " ", "4.d4"]);
	});

	it("but plays the whole aside, lead-in included", () => {
		expect(content[0].marks[0].attrs).toEqual({ board: 1, from: 4, moves: "Nc3 Nc6 d4", at: 2 });
		expect(content[2].marks[0].attrs.at).toBe(3);
	});
});

describe("a written line reading as one", () => {
	const written = content => content.filter(c => c.marks).map(c => ({ text: c.text, at: c.marks[0].attrs.at, moves: c.marks[0].attrs.moves }));
	const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
	const line = ["e4", "e5", "Nf3", "Nc6", "Bc4"];
	const fen = replayMoves({ fen: START, moves: line }).fens[2];

	it("reads when it opens on a Black move straight after the board's own moves", () => {
		const parsed = parseAside(fen, "Nf3 Nf6 Ng5");
		const content = moveRefContent({ board: 1, from: 2, moves: parsed.moves, infos: parsed.infos, line });
		expect(content.map(c => c.text).join("")).toBe("2.Nf3 Nf6 3.Ng5");
		expect(readsAsLine(written(content))).toBe(true);
	});

	it("does not, once its opening move is gone and a Black move is left without its number", () => {
		const parsed = parseAside(fen, "Nf3 Nf6 Ng5 d5");
		const tokens = written(moveRefContent({ board: 1, from: 2, moves: parsed.moves, infos: parsed.infos, line }));
		expect(tokens.map(t => t.text)).toEqual(["Nf6", "3.Ng5", "d5"]);
		expect(readsAsLine(tokens.slice(2))).toBe(false);
		expect(readsAsLine([tokens[0], tokens[2]])).toBe(false);
		expect(readsAsLine(tokens.slice(1))).toBe(true);
	});
});

describe("what reads as a line, by what stands ahead of it", () => {
	const nf6 = [{ text: "Nf6", at: 1, moves: "Nf6 Ng5" }];
	it("an unnumbered first move reads only straight after the board's own move", () => {
		expect(readsAsLine(nf6, "Also 2.Nf3 ")).toBe(true);
		expect(readsAsLine(nf6, "Also ")).toBe(false);
	});
});

describe("the lines Shift+arrows step between", () => {
	it("leave out a line that is broken", () => {
		const root = document.createElement("div");
		root.innerHTML = '<p><span data-move-ref="1" data-from="2" data-moves="Nf6" data-at="1" class="move-ref broken">Nd5</span> <span data-move-ref="1" data-from="4" data-moves="Bb5" data-at="1" class="move-ref">3.Bb5</span></p>';
		expect(moveRefLines(root, 1).map(l => l.moves.join(" "))).toEqual(["Bb5"]);
	});
});

describe("castling written with zeros", () => {
	it("plays, alone or after its number", () => {
		const fen = "r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1";
		expect(parseAside(fen, "0-0 0-0-0")).toMatchObject({ moves: ["O-O", "O-O-O"], error: null });
		expect(parseAside(fen, "1.0-0 1...0-0")).toMatchObject({ moves: ["O-O", "O-O"], error: null });
	});
});
