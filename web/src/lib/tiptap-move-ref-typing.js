import { Extension } from "@tiptap/core"
import { Plugin } from "@tiptap/pm/state"
import { closeHistory } from "@tiptap/pm/history"
import { replayMoves } from "./board-utils.js"
import { parseAside, moveRefContent } from "./tiptap-move-ref.js"
import { pastingPlain } from "./tiptap-chessboard-block/caret.js"
import { boardFromPaste } from "./tiptap-chessboard-block/paste.js"

// A line written in brackets the way a Chessable comment writes one —
// "(5.Nc3 Nf6 6.Bg5)", "(5...Nf6)" — becomes moves wired to a board, as the
// Insert moves panel writes them, when its ")" is typed or it is pasted. Its
// move number places it: "5." stands in for White's 5th move, "5..." for
// Black's. The board is the nearest one above the text; "(2 5.Nc3)" names
// board 2 instead. A line that does not play there is tried on the card's
// other boards, and one that plays on none stays the text it was, so brackets
// in prose are never touched. The brackets stay; one undo gives back the line
// as it was typed.

// what follows "(": an optional board number, then a move number and moves
const LINE_BODY = String.raw`(?:(\d+)\s+)?(\d+\s*(?:\.\.\.|…|\.)[^()\n]*)`;
const OPEN_LINE = new RegExp(String.raw`\(${LINE_BODY}$`);
const LINES = new RegExp(String.raw`\(${LINE_BODY}\)`, "g");

// The card-wide number of the board standing nearest above `pos` on this
// side: the last board of the last block before it. A side with none above
// the text falls back on the front's last board, from the back (`offset`
// boards come before this side); on the front, on nothing.
export const boardAbove = (doc, pos, offset = 0) => {
	let count = 0;
	doc.forEach((node, at) => {
		if (node.type.name === "chessboardBlock" && at + node.nodeSize <= pos) count += node.attrs.boards?.length ?? 0;
	});
	return count > 0 ? offset + count : offset > 0 ? offset : null;
}

// The line written against one board: the position its move number names on
// that board's own line, and the moves from there, or null where it does not
// play.
const lineOnBoard = (board, body) => {
	const [, number, dots] = body.match(/^(\d+)\s*(\.\.\.|…|\.)/);
	const turn = dots === "." ? "w" : "b";
	const replay = replayMoves(board);
	const from = replay.fens.findIndex(fen => {
		const fields = fen.trim().split(/\s+/);
		return fields[1] === turn && Number(fields[5]) === Number(number);
	});
	if (from < 0) return null;
	const parsed = parseAside(replay.fens[from], body);
	if (parsed.error || parsed.moves.length === 0) return null;
	return moveRefContent({
		board: board.number,
		from,
		moves: parsed.moves,
		infos: parsed.infos,
		line: replay.moveInfos.map(info => info.san)
	});
}

// the line's moves, from the first board it plays on: the one named, or the
// nearest above and then the rest in order
const resolveLine = (cardBoards, nearest, named, body) => {
	const order = named != null
		? cardBoards.filter(b => b.number === Number(named))
		: [...cardBoards.filter(b => b.number === nearest), ...cardBoards.filter(b => b.number !== nearest)];
	for (const board of order) {
		const content = lineOnBoard(board, body);
		if (content) return content;
	}
	return null;
}

// the text nodes for content, wearing the marks the typed text had
const contentNodes = (schema, content, marks) => content.map(item => schema.text(
	item.text,
	[...marks, ...(item.marks ?? []).map(mark => schema.marks[mark.type].create(mark.attrs))]
));

// a textblock's text with one character per position, so a match's index is
// its offset into the block
const blockText = node => node.textBetween(0, node.content.size, undefined, "￼");

export const MoveRefTyping = Extension.create({
	name: "moveRefTyping",

	addOptions() {
		// boardsFor(): { boards: the card's boards [{ number, fen, moves }],
		// offset: how many of them stand before this side } — null leaves
		// typed lines as text
		return { boardsFor: null }
	},

	addProseMirrorPlugins() {
		const boardsFor = () => this.options.boardsFor?.() ?? null;

		// Every bracketed line inside [start, end) that plays, turned into
		// moves on tr, last first so the earlier positions hold.
		const convertRange = (tr, start, end, card) => {
			const found = [];
			tr.doc.nodesBetween(start, end, (node, pos) => {
				if (!node.isTextblock) return true;
				const text = blockText(node);
				for (const match of text.matchAll(LINES)) {
					const open = pos + 1 + match.index;
					const close = open + match[0].length - 1;
					if (open < start || close >= end) continue;
					const content = resolveLine(card.boards, boardAbove(tr.doc, open, card.offset), match[1], match[2].trim());
					if (content) found.push({ from: open + 1, to: close, content });
				}
				return false;
			});
			for (const { from, to, content } of found.reverse()) {
				const marks = tr.doc.resolve(from + 1).marks().filter(mark => mark.type.name !== "moveRef");
				tr.replaceWith(from, to, contentNodes(tr.doc.type.schema, content, marks));
			}
			return found.length > 0;
		}

		return [new Plugin({
			props: {
				handleTextInput: (view, from, to, text) => {
					if (text !== ")") return false;
					const card = boardsFor();
					if (!card?.boards.length) return false;
					const $from = view.state.doc.resolve(from);
					if (!$from.parent.isTextblock) return false;
					const before = blockText($from.parent).slice(0, $from.parentOffset);
					const match = before.match(OPEN_LINE);
					if (!match) return false;
					const open = from - match[0].length;
					if (!resolveLine(card.boards, boardAbove(view.state.doc, open, card.offset), match[1], match[2].trim())) return false;
					view.dispatch(view.state.tr.insertText(")", from, to));
					const tr = closeHistory(view.state.tr);
					convertRange(tr, open, from + 1, card);
					view.dispatch(tr);
					return true;
				},
				handlePaste: (view, event, slice) => {
					if (pastingPlain()) return false;
					const text = event.clipboardData?.getData("text/plain") ?? "";
					// a FEN or a game is the board paste's
					if (!text.includes("(") || boardFromPaste(text)) return false;
					const card = boardsFor();
					if (!card?.boards.length) return false;
					const plays = [...text.matchAll(LINES)].some(match =>
						resolveLine(card.boards, null, match[1], match[2].trim()));
					if (!plays) return false;
					const start = view.state.selection.from;
					view.dispatch(view.state.tr.replaceSelection(slice).setMeta("paste", true).setMeta("uiEvent", "paste"));
					const tr = closeHistory(view.state.tr);
					if (convertRange(tr, start, view.state.selection.to, card)) view.dispatch(tr);
					return true;
				}
			}
		})];
	}
})
