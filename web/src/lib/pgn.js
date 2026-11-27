import { Chess } from "chess.js"
import { isValidFen } from "./isValidFen.js"
import { possibleCastling } from "./castling.js"

// the first game of a PGN holding several (a whole study, an export): it ends
// where a tag line follows its moves
const TAG = /^\s*\[[A-Za-z0-9_]+\s+"/;
const firstGame = text => {
	const lines = text.split(/\r?\n/);
	let moved = false;
	for (const [i, line] of lines.entries()) {
		if (TAG.test(line)) {
			if (moved) return lines.slice(0, i).join("\n");
		} else if (line.trim()) moved = true;
	}
	return text;
}

// the game's comments taken out of its moves: chess.js rejects two in a row,
// as Lichess writes them (an eval, then the opening's name), and the board
// keeps none. A tag stays as it is, braces in its value and all, wherever it
// sits; a comment runs in braces, or after ";" to the line's end.
const TAG_OR_COMMENT = /(\[[A-Za-z0-9_]+\s+"(?:[^"\\]|\\.)*"\s*\])|\{[^}]*\}|;[^\n]*/g;
const withoutComments = game => game.replace(TAG_OR_COMMENT, (_, tag) => tag ?? " ");

// A PGN pasted where a FEN goes, as a board: the position it starts from (its
// FEN tag, else the usual start) and its main line in SAN. Comments, clock
// times and variations are left behind, and so are any games after the first.
// Null for a FEN, and for text that is not a PGN with a move or a position in it.
const boardFromPgn = text => {
	if (typeof text !== "string" || !text.trim() || isValidFen(text)) return null;
	const chess = new Chess();
	try {
		chess.loadPgn(firstGame(withoutComments(text)).replace(/(\[FEN\s+")([^"]*)/, (_, tag, fen) => tag + possibleCastling(fen)));
	} catch {
		return null;
	}
	const moves = chess.history({ verbose: true });
	if (moves.length === 0 && !chess.getHeaders().FEN) return null;
	return { fen: moves.length > 0 ? moves[0].before : chess.fen(), moves: moves.map(move => move.san) };
}

const START = new Chess().fen();

// A board as PGN for other apps: its start position as tags unless it is the
// usual start, then its line, numbered as Lichess writes it. Null without
// moves, or with one standard chess cannot play (a free-form setup, a
// passed turn).
const pgnFromBoard = ({ fen: given, moves }) => {
	if (!moves?.length) return null;
	const fen = possibleCastling(given);
	const chess = new Chess();
	try {
		chess.load(fen);
		for (const san of moves) chess.move(san);
	} catch {
		return null;
	}
	const line = chess.history({ verbose: true }).map((move, i) => {
		const number = move.before.split(" ")[5];
		if (move.color === "w") return `${number}. ${move.san}`;
		return i === 0 ? `${number}... ${move.san}` : move.san;
	});
	const tags = fen.trim() === START ? "" : `[SetUp "1"]\n[FEN "${fen.trim()}"]\n\n`;
	return tags + line.join(" ");
}

export { boardFromPgn, pgnFromBoard }
