import { Extension } from "@tiptap/core"
import { Plugin } from "@tiptap/pm/state"
import { Mapping } from "@tiptap/pm/transform"
import { closeHistory } from "@tiptap/pm/history"
import { newBoard } from "$lib/card-utils.js"
import { isValidFen } from "$lib/isValidFen.js"
import { boardFromPgn } from "$lib/pgn.js"
import { boardCaret } from "$lib/block-caret-state.svelte.js"
import { pastingPlain, virtualActive, pasteAtVirtualCaret, insertBlockWithBoards } from "./caret.js"

// A PGN needs a tag line or a move number to count: a bare "e4" or "Nf3" in
// the clipboard is a word of text, not a game
const PGN_MARK = /^\s*\[[A-Za-z0-9_]+\s+"|(^|\s)\d+\s*\.(?!\d)/m;

export const boardFromPaste = text => {
	const trimmed = text.trim();
	if (isValidFen(trimmed)) return newBoard(trimmed.split(/\s+/).join(" "));
	if (!PGN_MARK.test(trimmed)) return null;
	const game = boardFromPgn(trimmed);
	return game && { ...newBoard(game.fen), moves: game.moves };
}

// tr's document back to doc: one replace over the part that differs, so it
// holds whatever else changed the paste (the editor's own paste rules)
const restoreDoc = (tr, doc) => {
	const start = doc.content.findDiffStart(tr.doc.content);
	if (start == null) return;
	let { a: endA, b: endB } = doc.content.findDiffEnd(tr.doc.content);
	const overlap = start - Math.min(endA, endB);
	if (overlap > 0) {
		endA += overlap;
		endB += overlap;
	}
	tr.replace(start, endB, doc.slice(start, endA));
	if (!tr.doc.eq(doc)) tr.replaceWith(0, tr.doc.content.size, doc.content);
}

// A pasted FEN or PGN becomes a board, its editor open on the moves stage,
// where Ctrl+K would put one and over what was selected. It is the text's
// paste followed by a second undo step turning it into the board, so one
// undo gives back the text it would have been. Ctrl+Shift+V pastes the text
// as it is.
export const BoardPaste = Extension.create({
	name: "boardPaste",

	addOptions() {
		return { ui: null }
	},

	addProseMirrorPlugins() {
		const ui = this.options.ui;
		return [new Plugin({
			props: {
				handlePaste: (view, event, slice) => {
					if (pastingPlain()) return false;
					const board = boardFromPaste(event.clipboardData?.getData("text/plain") ?? "");
					if (!board) return false;
					if (ui) {
						ui.editingIds.add(board.id);
						(ui.openInMovesIds ??= new Set()).add(board.id);
					}
					const before = view.state;
					const caret = virtualActive(before) ? { ...boardCaret } : null;
					view.dispatch(before.tr.replaceSelection(slice).setMeta("paste", true).setMeta("uiEvent", "paste"));
					const tr = closeHistory(view.state.tr);
					restoreDoc(tr, before.doc);
					tr.setSelection(before.selection.map(tr.doc, new Mapping()));
					if (caret) return pasteAtVirtualCaret(view, [board], tr, caret);
					insertBlockWithBoards(view, [board], tr.deleteSelection());
					return true;
				}
			}
		})];
	}
})
