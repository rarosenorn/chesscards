import { Extension } from "@tiptap/core"
import { Plugin } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"
import { LINE, resolveLine, defaultBoard, lineBodyText } from "./move-lines.js"

// The lines of moves in a card's text (move-lines.js) as the editor shows
// them: plain text, like the text around them, underlined in red from where
// one stops being written the one right way.

// a textblock's text, one character per position
const blockText = node => node.textBetween(0, node.content.size, undefined, "￼");

// how many of this side's boards stand above `pos`
const boardsAbove = (doc, pos) => {
	let count = 0;
	doc.forEach((node, at) => {
		if (node.type.name === "chessboardBlock" && at + node.nodeSize <= pos) count += node.attrs.boards?.length ?? 0;
	});
	return count;
}

// The board text at `pos` plays its lines on by default: the nearest above in
// the card's reading order (`offset` boards come before this side), or the
// first below. `card` is boardsFor()'s { boards, offset }.
export const defaultBoardAt = (doc, pos, card) =>
	defaultBoard(card.offset + boardsAbove(doc, pos), card.boards.length);

// every line in the document: { open, close, body, line } — positions of its
// braces, its inside, and how it plays (resolveLine)
const linesIn = (doc, card) => {
	const found = [];
	doc.descendants((node, pos) => {
		if (!node.isTextblock) return true;
		const text = blockText(node);
		for (const match of text.matchAll(LINE)) {
			const open = pos + 1 + match.index;
			const close = open + match[0].length - 1;
			found.push({ open, close, body: match[1], line: resolveLine(match[1], card.boards, defaultBoardAt(doc, open, card)) });
		}
		return false;
	});
	return found;
}

// The line the caret is in or right beside: what the Insert moves panel opens
// on to rewrite — { board, from, moves, range, source }. A line that does not
// play opens with its board and its moves as written, from the line's end.
export const lineAt = (state, card) => {
	if (!card) return null;
	const { from, to } = state.selection;
	const found = linesIn(state.doc, card).find(l => l.open <= from && to <= l.close + 1);
	if (!found) return null;
	const range = { from: found.open, to: found.close + 1 };
	const source = state.doc.textBetween(range.from, range.to);
	if (!found.line.error) return { board: found.line.board, from: found.line.from, moves: found.line.moves.join(" "), range, source };
	const named = /^\s*(\d+)\s+(?=\d)/.exec(found.body);
	return { board: named ? Number(named[1]) : defaultBoardAt(state.doc, found.open, card), from: null, moves: lineBodyText(found.body), range, source };
}

// whether the line the panel opened on is still where it was, as it was
export const lineStillAt = (state, editing) =>
	editing.range.to <= state.doc.content.size && state.doc.textBetween(editing.range.from, editing.range.to) === editing.source;

export const MoveLines = Extension.create({
	name: "moveLines",

	addOptions() {
		// boardsFor(): { boards: the card's boards [{ number, fen, moves }],
		// offset: how many of them come before this side }
		return { boardsFor: null }
	},

	addProseMirrorPlugins() {
		const options = this.options;
		return [new Plugin({
			props: {
				decorations: state => {
					const card = options.boardsFor?.();
					if (!card) return null;
					const decorations = [];
					for (const { open, close, line } of linesIn(state.doc, card)) {
						// the inside starts one past the brace
						if (line.error) decorations.push(Decoration.inline(open + 1 + line.error.offset, close, { class: "line-code-invalid" }));
					}
					return decorations.length ? DecorationSet.create(state.doc, decorations) : null;
				}
			}
		})];
	}
})
