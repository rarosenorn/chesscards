import { Extension } from "@tiptap/core"
import { Plugin, PluginKey } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"
import { closeHistory, isHistoryTransaction } from "@tiptap/pm/history"
import { replayMoves } from "./board-utils.js"
import { parseAside, moveRefContent, cleanMoveToken } from "./tiptap-move-ref.js"
import { pastingPlain, virtualActive } from "./tiptap-chessboard-block/caret.js"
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
//
// A closed line that plays nowhere is underlined in red from the move that
// fails, as a spelling mistake is, and turns into moves the moment an edit
// inside it makes it play.

// what follows "(": an optional board number, then a move number and moves
const LINE_BODY = String.raw`(?:(\d+)\s+)?(\d+\s*(?:\.\.\.|…|\.)[^()\n]*)`;
const OPEN_LINE = new RegExp(String.raw`\(${LINE_BODY}$`);
const LINES = new RegExp(String.raw`\(${LINE_BODY}\)`, "g");

const CONVERTED = "moveRefConverted";
const pendingKey = new PluginKey("moveRefPending");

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

// The line written against one board: the ply its move number names on that
// board's own line and how it plays from there — { from, parsed, replay }, or
// null where the board's line has no such position.
const placeOnBoard = (board, body) => {
	const [, number, dots] = body.match(/^(\d+)\s*(\.\.\.|…|\.)/);
	const turn = dots === "." ? "w" : "b";
	const replay = replayMoves({ fen: board.fen, moves: board.moves ?? [] });
	const from = replay.fens.findIndex(fen => {
		const fields = fen.trim().split(/\s+/);
		return fields[1] === turn && Number(fields[5]) === Number(number);
	});
	if (from < 0) return null;
	return { from, parsed: parseAside(replay.fens[from], body), replay };
}

// the line's moves on one board, or null where they do not play —
// remembered, since the editor asks on every keystroke
const linesSeen = new Map();
const lineOnBoard = (board, body) => {
	const key = `${board.number}|${board.fen}|${(board.moves ?? []).join(" ")}|${body}`;
	if (!linesSeen.has(key)) {
		if (linesSeen.size > 2000) linesSeen.clear();
		linesSeen.set(key, writeLine(board, body));
	}
	return linesSeen.get(key);
}
const writeLine = (board, body) => {
	const placed = placeOnBoard(board, body);
	if (!placed || placed.parsed.error || placed.parsed.moves.length === 0) return null;
	return moveRefContent({
		board: board.number,
		from: placed.from,
		moves: placed.parsed.moves,
		infos: placed.parsed.infos,
		line: placed.replay.moveInfos.map(info => info.san)
	});
}

// the boards a line is tried on: the one named, or the nearest above and
// then the rest in order
const boardOrder = (cardBoards, nearest, named) => named != null
	? cardBoards.filter(b => b.number === Number(named))
	: [...cardBoards.filter(b => b.number === nearest), ...cardBoards.filter(b => b.number !== nearest)];

const resolveLine = (cardBoards, nearest, named, body) => {
	for (const board of boardOrder(cardBoards, nearest, named)) {
		const content = lineOnBoard(board, body);
		if (content) return content;
	}
	return null;
}

// Where a line that plays nowhere goes wrong, as an offset into its body: the
// move that fails on the board it was meant for (the first it is tried on),
// or the whole of it when that board has no such move number.
const failureIn = (cardBoards, nearest, named, body) => {
	const board = boardOrder(cardBoards, nearest, named)[0];
	const placed = board && placeOnBoard(board, body);
	if (!placed || !placed.parsed.error) return 0;
	let seen = 0;
	for (const match of body.matchAll(/\S+/g)) {
		if (!cleanMoveToken(match[0])) continue;
		if (seen === placed.parsed.moves.length) return match.index;
		seen += 1;
	}
	return 0;
}

// the text nodes for content, wearing the marks the typed text had
const contentNodes = (schema, content, marks) => content.map(item => schema.text(
	item.text,
	[...marks, ...(item.marks ?? []).map(mark => schema.marks[mark.type].create(mark.attrs))]
));

// a textblock's text with one character per position, so a match's index is
// its offset into the block
const blockText = node => node.textBetween(0, node.content.size, undefined, "￼");

const hasMoves = (doc, from, to) => {
	let found = false;
	doc.nodesBetween(from, to, node => {
		if (node.marks?.some(mark => mark.type.name === "moveRef")) found = true;
	});
	return found;
}

// every closed bracketed line in the document's textblocks not yet made of
// moves: { open, close, named, body, bodyFrom } in document positions
const bracketLines = (doc, from = 0, to = doc.content.size) => {
	const lines = [];
	doc.nodesBetween(from, to, (node, pos) => {
		if (!node.isTextblock) return true;
		for (const match of blockText(node).matchAll(LINES)) {
			const open = pos + 1 + match.index;
			const close = open + match[0].length - 1;
			if (hasMoves(doc, open, close)) continue;
			const body = match[2].trimEnd();
			lines.push({ open, close, named: match[1], body, bodyFrom: close - match[2].length });
		}
		return false;
	});
	return lines;
}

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

		// Every bracketed line that plays among `lines`, turned into moves on
		// tr, last first so the earlier positions hold.
		const convertLines = (tr, lines, card) => {
			const found = lines.flatMap(line => {
				const content = resolveLine(card.boards, boardAbove(tr.doc, line.open, card.offset), line.named, line.body);
				return content ? [{ from: line.open + 1, to: line.close, content }] : [];
			});
			for (const { from, to, content } of found.reverse()) {
				const marks = tr.doc.resolve(from + 1).marks().filter(mark => mark.type.name !== "moveRef");
				tr.replaceWith(from, to, contentNodes(tr.doc.type.schema, content, marks));
			}
			return found.length > 0;
		}
		const convertRange = (tr, start, end, card) =>
			convertLines(tr, bracketLines(tr.doc, start, end).filter(l => l.open >= start && l.close < end), card);

		return [new Plugin({
			key: pendingKey,
			// The ranges the last edit touched, in the document it left: a line
			// there that has come to play is turned into moves just after it
			// (an undo, a paste and a conversion are left as they are).
			state: {
				init: () => null,
				apply: (tr, value) => {
					if (!tr.docChanged) return value;
					if (isHistoryTransaction(tr) || tr.getMeta(CONVERTED) || tr.getMeta("paste")) return null;
					const ranges = [];
					tr.steps.forEach((step, i) => {
						const rest = tr.mapping.slice(i + 1);
						step.getMap().forEach((_from, _to, start, end) => ranges.push([rest.map(start, -1), rest.map(end, 1)]));
					});
					return ranges;
				}
			},
			view: () => ({
				update: view => {
					const ranges = pendingKey.getState(view.state);
					if (!ranges?.length) return;
					queueMicrotask(() => {
						if (view.isDestroyed || pendingKey.getState(view.state) !== ranges) return;
						const card = boardsFor();
						if (!card?.boards.length) return;
						const touched = bracketLines(view.state.doc).filter(line =>
							ranges.some(([start, end]) => start <= line.close && end >= line.open));
						if (touched.length === 0) return;
						const tr = closeHistory(view.state.tr).setMeta(CONVERTED, true);
						if (convertLines(tr, touched, card)) view.dispatch(tr);
					});
				}
			}),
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
					if (hasMoves(view.state.doc, open, from)) return false;
					if (!resolveLine(card.boards, boardAbove(view.state.doc, open, card.offset), match[1], match[2].trim())) return false;
					view.dispatch(view.state.tr.insertText(")", from, to).setMeta(CONVERTED, true));
					const tr = closeHistory(view.state.tr).setMeta(CONVERTED, true);
					convertRange(tr, open, from + 1, card);
					view.dispatch(tr);
					return true;
				},
				handlePaste: (view, event, slice) => {
					// a paste between boards is the boards' own to place
					if (pastingPlain() || virtualActive(view.state)) return false;
					const text = event.clipboardData?.getData("text/plain") ?? "";
					// a FEN or a game is the board paste's
					if (!text.includes("(") || boardFromPaste(text)) return false;
					const card = boardsFor();
					if (!card?.boards.length) return false;
					const plays = [...text.matchAll(LINES)].some(match =>
						resolveLine(card.boards, null, match[1], match[2].trim()));
					if (!plays) return false;
					const start = view.state.selection.from;
					view.dispatch(view.state.tr.replaceSelection(slice).scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste"));
					const tr = closeHistory(view.state.tr).setMeta(CONVERTED, true);
					if (convertRange(tr, start, view.state.selection.to, card)) view.dispatch(tr);
					return true;
				},
				// a closed line that plays nowhere, underlined from where it fails
				decorations: state => {
					const card = boardsFor();
					if (!card?.boards.length) return null;
					const decorations = [];
					for (const line of bracketLines(state.doc)) {
						const nearest = boardAbove(state.doc, line.open, card.offset);
						if (resolveLine(card.boards, nearest, line.named, line.body)) continue;
						const from = line.bodyFrom + failureIn(card.boards, nearest, line.named, line.body);
						const to = line.bodyFrom + line.body.length;
						if (from < to) decorations.push(Decoration.inline(from, to, { class: "move-line-invalid" }));
					}
					return decorations.length ? DecorationSet.create(state.doc, decorations) : null;
				}
			}
		})];
	}
})
