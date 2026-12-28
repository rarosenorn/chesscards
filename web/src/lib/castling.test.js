import { describe, it, expect } from "vitest"
import { possibleCastling } from "./castling.js"
import { pgnFromBoard, boardFromPgn } from "./pgn.js"
import { tryMove } from "./played-move.js"
import { isPositionFinished } from "./board-utils.js"

describe("castling rights a position cannot hold", () => {
	it("go where the king or the rook is off its square; the rest stay", () => {
		expect(possibleCastling("K7/1R6/6k1/7p/8/8/8/8 w KQ - 0 1")).toBe("K7/1R6/6k1/7p/8/8/8/8 w - - 0 1");
		expect(possibleCastling("r3k3/8/8/8/8/8/8/4K2R w KQkq - 0 1")).toBe("r3k3/8/8/8/8/8/8/4K2R w Kq - 0 1");
		expect(possibleCastling("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1")).toBe("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
		expect(possibleCastling("4k3/8/8/8/8/8/8/4K3 b - - 3 9")).toBe("4k3/8/8/8/8/8/8/4K3 b - - 3 9");
	})

	it("no longer stop the board's other uses: a move played on an interactive board, a mate, a PGN copied out or pasted in", () => {
		const fen = "K7/1R6/6k1/7p/8/8/8/8 w KQ - 0 1";
		expect(tryMove(fen, "Rb5", "b7", "b5")).toMatchObject({ san: "Rb5", theMove: true });
		expect(isPositionFinished("7k/8/6K1/8/8/8/8/R7 b KQ - 0 1")).toBe(false);
		expect(isPositionFinished("R6k/8/6K1/8/8/8/8/8 b KQ - 0 1")).toBe(true);
		expect(pgnFromBoard({ fen, moves: ["Rb5", "h4"] })).toBe('[SetUp "1"]\n[FEN "K7/1R6/6k1/7p/8/8/8/8 w - - 0 1"]\n\n1. Rb5 h4');
		expect(boardFromPgn(`[SetUp "1"]\n[FEN "${fen}"]\n\n1. Rb5 h4 2. Ka7`)?.moves).toEqual(["Rb5", "h4", "Ka7"]);
	})
})
