import { Extension } from "@tiptap/core"
import { Plugin } from "@tiptap/pm/state"
import { Mapping } from "@tiptap/pm/transform"
import { closeHistory } from "@tiptap/pm/history"
import { newBoard } from "$lib/card-utils.js"
import { isValidFen } from "$lib/isValidFen.js"
import { boardFromPgn } from "$lib/pgn.js"
import { insertChessboardBlock, insertBoardAtCaret } from "./insert.js"
import { pastingPlain } from "./caret.js"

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

// A pasted FEN or PGN becomes a board, its editor open on the moves stage.
// Between boards it joins that row; in text it is the text's paste followed
// by a second undo step turning it into the board, so one undo gives back
// the text it would have been. Ctrl+Shift+V pastes the text as it is.
export const BoardPaste = Extension.create({
	name: "boardPaste",

	addOptions() {
		return { ui: null }
	},

	addProseMirrorPlugins() {
		const editor = this.editor;
		const ui = this.options.ui;
		return [new Plugin({
			props: {
				handlePaste: (view, event, slice) => {
					if (pastingPlain()) return false;
					const board = boardFromPaste(event.clipboardData?.getData("text/plain") ?? "");
					if (!board) return false;
					if (ui) (ui.openInMovesIds ??= new Set()).add(board.id);
					if (insertBoardAtCaret(editor, ui, board)) return true;
					const before = view.state.selection;
					const pasted = view.state.tr.replaceSelection(slice).setMeta("paste", true).setMeta("uiEvent", "paste");
					view.dispatch(pasted);
					const tr = closeHistory(view.state.tr);
					for (let i = pasted.steps.length - 1; i >= 0; i--) tr.step(pasted.steps[i].invert(pasted.docs[i]));
					tr.setSelection(before.map(tr.doc, new Mapping()));
					insertChessboardBlock(editor, ui, board, tr);
					return true;
				}
			}
		})];
	}
})
