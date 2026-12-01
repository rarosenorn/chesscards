import { describe, it, expect } from "vitest"
import { resolveLine, lineText, withMoveLines, defaultBoard, plainLines, numberedBoards, firstSteppableBoard, frontLabel } from "./move-lines.js"
import { replayMoves } from "./board-utils.js"
import { ttGenerateHTML } from "./tiptap-utility.js"

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const ITALIAN = ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5"];
const SICILIAN = ["e4", "c5", "Nf3", "d6"];
const boards = [{ number: 1, fen: START, moves: ITALIAN }, { number: 2, fen: START, moves: SICILIAN }];

describe("a line's text", () => {
	it("plays from the position its first move's number names, on the default board", () => {
		const line = resolveLine("3...Nf6 4.Ng5", boards, 1);
		expect(line).toMatchObject({ board: 1, from: 5, moves: ["Nf6", "Ng5"], error: null });
		expect(line.labels.map(l => l.text)).toEqual(["3…Nf6", "4.Ng5"]);
	});

	it("has one spelling: numbers where they belong and nowhere else", () => {
		expect(resolveLine("3...Nf6 Ng5", boards, 1).error.offset).toBe(8);
		expect(resolveLine("3...Nf6 4.Ng5 4...d5", boards, 1).error).toMatchObject({ offset: 14, message: "Write it d5" });
		expect(resolveLine("Nf6 4.Ng5", boards, 1).error.message).toBe("The first move needs its number");
		expect(resolveLine("4...Nf6", boards, 1).error.message).toBe("Board 1's line has no move 4...");
		expect(resolveLine("3...Nf6 4.Qh9", boards, 1).error).toMatchObject({ offset: 8, message: "Qh9 cannot be played here" });
		expect(resolveLine("3...Nf6", boards, 3).error.message).toBe("The card has no board");
		expect(resolveLine("5 3...Nf6", boards, 1).error.message).toBe("The card has no board 5");
	});

	it("has one spelling: … , castling with zeros, a missing check sign, a spare letter are all wrong", () => {
		expect(resolveLine("3…Nf6", boards, 1).error.offset).toBe(0);
		expect(resolveLine("3..Nf6", boards, 1).error.offset).toBe(0);
		expect(resolveLine("4.0-0", boards, 1).error.message).toBe("Write it 4.O-O");
		expect(resolveLine("4.O-O", boards, 1)).toMatchObject({ moves: ["O-O"], error: null });
		expect(resolveLine("4.Bxf7+", boards, 1)).toMatchObject({ error: null });
		expect(resolveLine("4.Bxf7", boards, 1).error.message).toBe("Write it 4.Bxf7+");
		expect(resolveLine("4.Ngg5", boards, 1).error.offset).toBe(0);
		expect(resolveLine("04.c3", boards, 1).error.offset).toBe(0);
	});

	it("has one spelling: one space between moves, none after a number or inside the braces", () => {
		expect(resolveLine("4.c3 Nf6", boards, 1).error).toBeNull();
		expect(resolveLine("4.c3  Nf6", boards, 1).error.offset).toBe(4);
		expect(resolveLine("4. c3 Nf6", boards, 1).error).toMatchObject({ offset: 0, message: "No space after a move's number" });
		expect(resolveLine("3... Nf6", boards, 1).error.offset).toBe(0);
		expect(resolveLine(" 4.c3", boards, 1).error.offset).toBe(0);
		expect(resolveLine("4.c3 ", boards, 1).error.offset).toBe(4);
		expect(resolveLine("4.c3\tNf6", boards, 1).error.offset).toBe(0);
	});

	it("names its board only when it is not the default, with one space after", () => {
		expect(resolveLine("2 3.d4", boards, 1)).toMatchObject({ board: 2, error: null });
		expect(resolveLine("1 4.c3", boards, 1).error).toMatchObject({ offset: 0, message: "Board 1 is this text's board already: leave its number out" });
		expect(resolveLine("2  3.d4", boards, 1).error.offset).toBe(1);
		expect(resolveLine(" 2 3.d4", boards, 1).error.offset).toBe(0);
		expect(resolveLine("02 3.d4", boards, 1).error.offset).toBe(0);
	});

	it("takes an annotation straight after a move, after its check sign", () => {
		const bishop = [{ number: 1, fen: START, moves: ["e4", "e5", "Nf3", "Nc6", "Bc4"] }];
		expect(resolveLine("3...Qh4? 4.Nxe5!!", bishop, 1).labels.map(l => l.text)).toEqual(["3…Qh4?", "4.Nxe5!!"]);
		expect(resolveLine("4.Bxf7+?!", boards, 1)).toMatchObject({ error: null });
		expect(resolveLine("4.Bxf7?!+", boards, 1).error.offset).toBe(0);
		expect(resolveLine("4.c3 Nf6 ?", boards, 1).error.offset).toBe(9);
	});

	it("is written back as it is typed, with the board's number only when it is not the default", () => {
		const fen = replayMoves({ fen: START, moves: ITALIAN }).fens[5];
		expect(lineText({ board: 1, fen, moves: ["Nf6", "Ng5", "d5"], fallback: 1 })).toBe("{3...Nf6 4.Ng5 d5}");
		expect(lineText({ board: 1, fen, moves: ["Nf6"], fallback: 2 })).toBe("{1 3...Nf6}");
		expect(lineText({ board: 1, fen, moves: ["Nf6", "Ng5"], fallback: 1, glyphs: ["?", "!"] })).toBe("{3...Nf6? 4.Ng5!}");
		expect(resolveLine("3...Nf6? 4.Ng5", boards, 1).glyphs).toEqual(["?", ""]);
	});
});

describe("the default board", () => {
	it("is the nearest above in reading order, or the first below", () => {
		expect(defaultBoard(0, 2)).toBe(1);
		expect(defaultBoard(1, 2)).toBe(1);
		expect(defaultBoard(2, 2)).toBe(2);
		expect(defaultBoard(0, 0)).toBe(null);
	});
});

describe("a card's text with lines", () => {
	const para = content => ({ type: "doc", content: [{ type: "paragraph", content }] });
	it("shows each move of a line as a move the board plays, the braces gone", () => {
		const doc = withMoveLines(para([{ type: "text", text: "Also {3...Nf6 4.Ng5}!" }]), { boards, fallback: 1 });
		const nodes = doc.content[0].content;
		expect(nodes.map(n => n.text)).toEqual(["Also ", "3…Nf6", " ", "4.Ng5", "!"]);
		expect(nodes[1].marks[0]).toEqual({ type: "moveRef", attrs: { board: 1, from: 5, moves: "Nf6 Ng5", at: 1 } });
		expect(nodes[3].marks[0].attrs.at).toBe(2);
	});

	it("keeps a bolded line's bold, across the nodes it was written in", () => {
		const doc = withMoveLines(para([{ type: "text", text: "{3...Nf6 " }, { type: "text", text: "4.Ng5}", marks: [{ type: "bold" }] }]), { boards, fallback: 1 });
		expect(doc.content[0].content.map(n => n.text)).toEqual(["3…Nf6", " ", "4.Ng5"]);
	});

	it("leaves a line that does not play as it was written, braces, board number and bold", () => {
		const doc = withMoveLines(para([{ type: "text", text: "Not {2 3...Qh9 " }, { type: "text", text: "4.g3}", marks: [{ type: "bold" }] }, { type: "text", text: " here" }]), { boards, fallback: 1 });
		expect(doc.content[0].content).toEqual([{ type: "text", text: "Not " }, { type: "text", text: "{2 3...Qh9 " }, { type: "text", text: "4.g3}", marks: [{ type: "bold" }] }, { type: "text", text: " here" }]);
	});

	it("plays two lines written touching, with no empty text between them", () => {
		const doc = withMoveLines(para([{ type: "text", text: "See {4.c3}{4.d3} or" }]), { boards, fallback: 1 });
		expect(doc.content[0].content.map(n => n.text)).toEqual(["See ", "4.c3", "4.d3", " or"]);
		expect(() => ttGenerateHTML(doc)).not.toThrow();
	});

	it("is not a line across a line break: the text stays as written, break and braces", () => {
		const doc = withMoveLines(para([{ type: "text", text: "{3...Nf6" }, { type: "hardBreak" }, { type: "text", text: "4.Ng5}" }]), { boards, fallback: 1 });
		expect(doc.content[0].content).toEqual([{ type: "text", text: "{3...Nf6" }, { type: "hardBreak" }, { type: "text", text: "4.Ng5}" }]);
	});

	it("reads without braces in a list of cards", () => {
		expect(plainLines("Play {2 3.d4 cxd4} now")).toBe("Play 3.d4 cxd4 now");
	});

	it("keeps a line that does not play as written in a list of cards, given the card's boards", () => {
		expect(plainLines("Play {2 3.d4 cxd4} or {3.d9}", { boards, fallback: 1 })).toBe("Play 3.d4 cxd4 or {3.d9}");
	});

	it("labels a card in a list by its front's first text, its lines read against the card's boards", () => {
		const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
		const words = t => ({ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: t ? [{ type: "text", text: t }] : [] }] } });
		const board = { type: "chessboards", content: [{ fen: START, moves: [] }] };
		expect(frontLabel([words(""), board, words("Try {1.e4 d6} or {1.e9}")], [])).toBe("Try 1.e4 d6 or {1.e9}");
		expect(frontLabel([board], [words("back")])).toBe(null);
	});

	it("numbers the card's boards front then back", () => {
		const side = moves => [{ type: "chessboards", content: [{ fen: START, moves }] }];
		expect(numberedBoards(side(ITALIAN), side(SICILIAN)).map(b => b.number)).toEqual([1, 2]);
	});
});

describe("firstSteppableBoard", () => {
	const boards = (...moves) => ({ type: "chessboards", content: moves.map(m => ({ fen: START, moves: m })) });
	const words = t => ({ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: t }] }] } });

	it("takes a board with no moves of its own that the text writes a line for", () => {
		expect(firstSteppableBoard([boards([]), words("{1.e4 d6}")], [])).toBe(0);
	});

	it("takes the board a line names, and a board with moves, whichever comes first", () => {
		expect(firstSteppableBoard([boards([], [], []), words("{2 1.d4}")], [boards(["e4"])])).toBe(1);
		expect(firstSteppableBoard([boards([], ["e4"], []), words("{1.d4}")], [])).toBe(1);
	});

	it("does not count a line that does not play, and is null with nothing to step", () => {
		expect(firstSteppableBoard([boards([]), words("{1.e5}")], [])).toBe(null);
		expect(firstSteppableBoard([words("no board {1.e4}")], [])).toBe(null);
	});

	it("counts a legacy FEN-string board as one with no moves", () => {
		expect(firstSteppableBoard([{ type: "chessboards", content: [START, { fen: START, moves: ["e4"] }] }], [])).toBe(1);
	});

	it("reads a line for a legacy FEN-string board against that FEN", () => {
		expect(firstSteppableBoard([{ type: "chessboards", content: [START] }, words("{1.e4}")], [])).toBe(0);
		expect(frontLabel([{ type: "chessboards", content: [START] }, words("Try {1.e4}")], [])).toBe("Try 1.e4");
	});

	it("leaves the back's lines out while the back is hidden", () => {
		expect(firstSteppableBoard([boards([], ["e4"])], [words("{1 1.d4}")], false)).toBe(1);
		expect(firstSteppableBoard([boards([], ["e4"])], [words("{1 1.d4}")])).toBe(0);
	});

	it("reads the back's text against the boards ahead of it", () => {
		expect(firstSteppableBoard([boards([])], [boards([]), words("{1.e4}")])).toBe(1);
	});
});
