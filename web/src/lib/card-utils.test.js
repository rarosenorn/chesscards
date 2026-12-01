import { describe, it, expect } from "vitest"
import { docPuzzlesWithoutBackBlocks, puzzleWithoutBackMessage, boardForJson } from "./card-utils.js"

// A puzzle with no back moves has nothing to play; the card is not saved.
describe("docPuzzlesWithoutBackBlocks", () => {
	const doc = (...boards) => ({ content: [{ type: "paragraph" }, { type: "chessboardBlock", attrs: { boards } }] });
	const board = extra => ({ fen: "8/8/8/8/8/8/8/8 w - - 0 1", moves: ["e4", "e5"], ...extra });

	it("names the puzzle boards with no back, by the numbers the card shows", () => {
		const numbers = docPuzzlesWithoutBackBlocks(doc(
			board({ puzzle: true, solutionFrom: 1 }),
			board({ puzzle: true }),
			board({}),
			board({ puzzle: true, solutionFrom: 2 })
		), 2);
		expect(numbers).toEqual([4, 6]);
		expect(puzzleWithoutBackMessage(numbers)).toBe("Boards 4, 6 are interactive but have no back moves");
		expect(puzzleWithoutBackMessage([1])).toBe("Board 1 is interactive but has no back moves");
	});

	it("keeps the puzzle mark on a board saved without back moves", () => {
		expect(boardForJson({ ...board({ puzzle: true }), annotations: {}, orientation: "w" }).puzzle).toBe(true);
		expect("puzzle" in boardForJson({ ...board({}), annotations: {}, orientation: "w" })).toBe(false);
	});
});
