import { describe, it, expect } from "vitest"
import { boardAlignment } from "./side-alignment.js"

const text = { type: "text", content: [] };
const lone = { type: "chessboards", content: [{}] };
const pair = { type: "chessboards", content: [{}, {}] };

describe("boardAlignment", () => {
	it("pins a side with a pair left", () => {
		expect(boardAlignment([text, pair], [lone])).toBe("left");
	});

	it("centers a side of lone boards whatever the other side holds", () => {
		expect(boardAlignment([lone], [pair])).toBe("center");
	});

	it("gives a side with no board the other side's axis", () => {
		expect(boardAlignment([text], [pair])).toBe("left");
		expect(boardAlignment([text], [lone])).toBe("center");
		expect(boardAlignment([text], [text])).toBe("center");
	});

	it("takes a missing side as empty", () => {
		expect(boardAlignment(undefined)).toBe("center");
		expect(boardAlignment(undefined, [pair])).toBe("left");
	});
});
