import { describe, it, expect } from "vitest"
import { docInteractiveWithoutBackBlocks, interactiveWithoutBackMessage, boardForJson } from "./card-utils.js"

// An interactive board with no back moves has nothing to play; the card is not saved.
describe("docInteractiveWithoutBackBlocks", () => {
	const doc = (...boards) => ({ content: [{ type: "paragraph" }, { type: "chessboardBlock", attrs: { boards } }] });
	const board = extra => ({ fen: "8/8/8/8/8/8/8/8 w - - 0 1", moves: ["e4", "e5"], ...extra });

	it("names the interactive boards with no back, by the numbers the card shows", () => {
		const numbers = docInteractiveWithoutBackBlocks(doc(
			board({ interactive: true, solutionFrom: 1 }),
			board({ interactive: true }),
			board({}),
			board({ interactive: true, solutionFrom: 2 })
		), 2);
		expect(numbers).toEqual([4, 6]);
		expect(interactiveWithoutBackMessage(numbers)).toBe("Boards 4, 6 are interactive but have no back moves");
		expect(interactiveWithoutBackMessage([1])).toBe("Board 1 is interactive but has no back moves");
	});

	it("keeps the interactive mark on a board saved without back moves", () => {
		expect(boardForJson({ ...board({ interactive: true }), annotations: {}, orientation: "w" }).interactive).toBe(true);
		expect("interactive" in boardForJson({ ...board({}), annotations: {}, orientation: "w" })).toBe(false);
	});
});
