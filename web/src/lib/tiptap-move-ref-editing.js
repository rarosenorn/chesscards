import { Extension } from "@tiptap/core"
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"
import { parseMoveRef, refPlays, readsAsLine } from "./tiptap-move-ref.js"

// The moves written in a card's text (tiptap-move-ref.js) as the editor
// handles them: a move is a letter and a line of them a word. The caret steps
// over a move in one go and never stands inside one, Backspace and Delete take
// a whole move, and nothing is typed into one; double-click selects the whole
// line, and Ctrl+arrows and Ctrl+Backspace/Delete jump over or take the whole
// line. Taking a move out of a line leaves the rest playing through it, as a
// line written from after unwritten moves does. A click on a move also plays
// the line to it on its board, and the move the board stands on is marked as
// on the card. A line that no longer plays on its board — its line changed
// under it — is underlined in red.

export const moveRefAtKey = new PluginKey("moveRefAt");

const refOf = node => node.marks.find(mark => mark.type.name === "moveRef")?.attrs ?? null;
const sameToken = (a, b) => a && b && a.board === b.board && a.from === b.from && a.moves === b.moves && a.at === b.at;
const sameLine = (a, b) => a && b && a.board === b.board && a.from === b.from && a.moves === b.moves;

// a textblock's moves: { from, to, ref } in document positions, adjacent text
// of one move merged
const tokensIn = (block, start) => {
	const tokens = [];
	block.forEach((child, offset) => {
		const ref = child.isText ? refOf(child) : null;
		const from = start + offset;
		const to = from + child.nodeSize;
		const last = tokens.at(-1);
		if (ref && last && last.to === from && sameToken(last.ref, ref)) last.to = to;
		else if (ref) tokens.push({ from, to, ref });
	});
	return tokens;
}

const blockTokens = (doc, pos) => {
	const $pos = doc.resolve(pos);
	return $pos.parent.isTextblock ? tokensIn($pos.parent, $pos.start()) : [];
}

// the move the position stands strictly inside, if any
const tokenInside = (doc, pos) => blockTokens(doc, pos).find(t => t.from < pos && pos < t.to) ?? null;
const tokenEndingAt = (doc, pos) => blockTokens(doc, pos).find(t => t.to === pos) ?? null;
const tokenStartingAt = (doc, pos) => blockTokens(doc, pos).find(t => t.from === pos) ?? null;

// The line a move belongs to: its moves that follow one another in the text
// with only spaces between them.
const lineOf = (doc, token) => {
	const tokens = blockTokens(doc, token.from).filter(t => sameLine(t.ref, token.ref));
	const index = tokens.findIndex(t => t.from === token.from);
	const gapFree = (a, b) => /^\s*$/.test(doc.textBetween(a.to, b.from));
	let first = index;
	while (first > 0 && gapFree(tokens[first - 1], tokens[first])) first -= 1;
	let last = index;
	while (last < tokens.length - 1 && gapFree(tokens[last], tokens[last + 1])) last += 1;
	return { from: tokens[first].from, to: tokens[last].to, ref: token.ref };
}

// a textblock's lines: its moves grouped as lineOf groups them, each line's
// moves in order
const linesIn = (doc, block, start) => {
	const lines = [];
	for (const token of tokensIn(block, start)) {
		const line = lines.at(-1);
		const last = line?.at(-1);
		if (last && sameLine(last.ref, token.ref) && /^\s*$/.test(doc.textBetween(last.to, token.from))) line.push(token);
		else lines.push([token]);
	}
	return lines;
}
const lineReads = (doc, line) => {
	const start = doc.resolve(line[0].from).start();
	return readsAsLine(
		line.map(t => ({ text: doc.textBetween(t.from, t.to), at: t.ref.at, moves: t.ref.moves })),
		doc.textBetween(start, line[0].from, undefined, "\ufffc")
	);
}

// The line the caret is on or beside, or the one the selection holds: what
// the Insert moves panel opens on to rewrite. { board, from, moves, range }
export const lineAt = state => {
	const { from, to, empty } = state.selection;
	const token = tokenEndingAt(state.doc, from) ?? tokenStartingAt(state.doc, from)
		?? (empty ? null : blockTokens(state.doc, from).find(t => t.from >= from && t.to <= to));
	if (!token) return null;
	const line = lineOf(state.doc, token);
	if (!empty && (from > line.from || to < line.to)) return null;
	return { board: line.ref.board, from: line.ref.from, moves: line.ref.moves, range: { from: line.from, to: line.to } };
}

// Whether the line the panel opened on (lineAt) is still where it was, so
// Insert can rewrite it: the text may have changed while the panel was open.
export const lineStillAt = (state, editing) => {
	const { from, to } = editing.range;
	if (to > state.doc.content.size) return false;
	const token = tokenStartingAt(state.doc, from);
	if (!token || !sameLine(token.ref, { board: editing.board, from: editing.from, moves: editing.moves })) return false;
	return lineOf(state.doc, token).to === to;
}

// A move's text as it was written: its SAN, after its number or not ("4.Ng5",
// "4…Nd5", "4...Nd5", "Nd5"). Anything else is what is left of one partly
// taken out.
export const wholeMove = (text, ref) => {
	const san = (ref.moves ?? "").split(" ")[ref.at - 1];
	if (!ref.moves || !san) return true;
	const escaped = san.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	return new RegExp(String.raw`^(\d+\s*(\.{1,3}|…)\s*)?${escaped}$`).test(text);
}

// where a position strictly inside a move goes: past it in the direction the
// caret was travelling, or to its nearer edge when it arrived from nowhere
const snap = (token, pos, previous) => {
	if (previous != null && previous <= token.from) return token.to;
	if (previous != null && previous >= token.to) return token.from;
	return pos - token.from <= token.to - pos ? token.from : token.to;
}

// the word keys: Alt on a Mac, Ctrl elsewhere (Alt+arrows are the browser's
// back and forward there)
const MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform ?? "");
const isWordKey = e => MAC ? e.altKey && !e.ctrlKey && !e.metaKey : e.ctrlKey && !e.altKey && !e.metaKey;

// from `pos` past the spaces before (left) or after it, within its textblock
const pastSpaces = (doc, pos, left) => {
	const $pos = doc.resolve(pos);
	if (!$pos.parent.isTextblock) return pos;
	const text = $pos.parent.textBetween(0, $pos.parent.content.size, undefined, "\ufffc");
	let offset = $pos.parentOffset;
	while (left ? offset > 0 && text[offset - 1] === " " : offset < text.length && text[offset] === " ") offset += left ? -1 : 1;
	return $pos.start() + offset;
}

export const MoveRefEditing = Extension.create({
	name: "moveRefEditing",

	addOptions() {
		// boardsFor(): { boards: the card's boards [{ id, number, fen, moves }] },
		// to tell a line that no longer plays; onMoveClick(ref) for a click
		return { boardsFor: null, onMoveClick: null }
	},

	addProseMirrorPlugins() {
		const options = this.options;
		return [new Plugin({
			key: moveRefAtKey,
			// where each board stands, by card-wide number ({ from, moves, at }),
			// handed in by the page as a transaction's meta
			state: {
				init: () => ({}),
				apply: (tr, value) => tr.getMeta(moveRefAtKey) ?? value
			},

			// the caret never rests inside a move, and a selection never
			// takes part of one
			appendTransaction: (transactions, oldState, newState) => {
				if (!transactions.some(tr => tr.selectionSet || tr.docChanged)) return null;
				// what is left of a move partly taken out (a word deleted across
				// it by the browser, say) goes with it: a letter is there or not
				if (transactions.some(tr => tr.docChanged)) {
					const remnants = [];
					newState.doc.descendants((node, pos) => {
						if (!node.isTextblock) return true;
						for (const token of tokensIn(node, pos + 1)) {
							if (!wholeMove(newState.doc.textBetween(token.from, token.to), token.ref)) remnants.push(token);
						}
						return false;
					});
					if (remnants.length) {
						const tr = newState.tr;
						for (const token of remnants.reverse()) tr.delete(token.from, token.to);
						return tr;
					}
				}
				const sel = newState.selection;
				if (!(sel instanceof TextSelection)) return null;
				// a click lands from nowhere: it goes to the nearer edge
				let previous = transactions.some(tr => tr.getMeta("pointer")) ? null : oldState.selection.head;
				if (previous != null) for (const tr of transactions) previous = tr.mapping.map(previous);
				const inHead = tokenInside(newState.doc, sel.head);
				const inAnchor = sel.empty ? null : tokenInside(newState.doc, sel.anchor);
				if (!inHead && !inAnchor) return null;
				const head = inHead ? snap(inHead, sel.head, previous) : sel.head;
				// the anchor widens away from the head, taking the whole move
				const anchor = inAnchor ? (sel.anchor < sel.head ? inAnchor.from : inAnchor.to) : sel.empty ? head : sel.anchor;
				return newState.tr.setSelection(TextSelection.create(newState.doc, anchor, head));
			},

			props: {
				handleKeyDown: (view, e) => {
					const { state } = view;
					const { from, empty } = state.selection;
					const back = e.key === "Backspace";
					const forward = e.key === "Delete";
					if ((back || forward) && empty && !e.shiftKey) {
						const word = isWordKey(e);
						if (!word && (e.ctrlKey || e.altKey || e.metaKey)) return false;
						// the word keys take the spaces between the caret and the line
						// with it, as they take a word's
						const edge = word ? pastSpaces(state.doc, from, back) : from;
						const token = back ? tokenEndingAt(state.doc, edge) : tokenStartingAt(state.doc, edge);
						if (!token) return false;
						const line = word ? lineOf(state.doc, token) : token;
						const range = back ? { from: line.from, to: from } : { from, to: line.to };
						view.dispatch(state.tr.delete(range.from, range.to).scrollIntoView());
						return true;
					}
					if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && isWordKey(e)) {
						const left = e.key === "ArrowLeft";
						// spaces before the line are part of the jump, as a word's are
						const pos = pastSpaces(state.doc, state.selection.head, left);
						const token = left ? tokenEndingAt(state.doc, pos) : tokenStartingAt(state.doc, pos);
						if (!token) return false;
						const line = lineOf(state.doc, token);
						const target = left ? line.from : line.to;
						const anchor = e.shiftKey ? state.selection.anchor : target;
						view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, anchor, target)).scrollIntoView());
						return true;
					}
					return false;
				},
				handleTextInput: (view, from, to) => {
					const token = tokenInside(view.state.doc, from) ?? (from !== to ? tokenInside(view.state.doc, to) : null);
					return !!token;
				},
				handleDoubleClick: (view, pos) => {
					const token = blockTokens(view.state.doc, pos).find(t => t.from <= pos && pos < t.to);
					if (!token) return false;
					const line = lineOf(view.state.doc, token);
					view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, line.from, line.to)));
					return true;
				},
				handleClick: (view, pos, e) => {
					const el = e.target?.closest?.("[data-move-ref]");
					const ref = el ? parseMoveRef(el) : null;
					if (!ref) return false;
					const boards = options.boardsFor?.()?.boards;
					const $pos = view.state.doc.resolve(pos);
					const line = $pos.parent.isTextblock
						? linesIn(view.state.doc, $pos.parent, $pos.start()).find(l => l.some(t => t.from <= pos && pos <= t.to))
						: null;
					if ((!boards || refPlays(boards, ref)) && (!line || lineReads(view.state.doc, line))) options.onMoveClick?.(ref);
					return false;
				},
				// the move each board stands on, as the card marks it, and the
				// lines that no longer play on theirs
				decorations: state => {
					const at = moveRefAtKey.getState(state) ?? {};
					const boards = options.boardsFor?.()?.boards ?? null;
					const decorations = [];
					const plays = new Map();
					state.doc.descendants((node, pos) => {
						if (!node.isTextblock) return true;
						for (const line of linesIn(state.doc, node, pos + 1)) {
							const { board, from, moves } = line[0].ref;
							const key = `${board} ${from} ${moves}`;
							if (boards && !plays.has(key)) plays.set(key, refPlays(boards, line[0].ref));
							const broken = (boards && !plays.get(key)) || !lineReads(state.doc, line);
							for (const token of line) {
								const stands = at[board];
								if (!broken && stands && stands.from === from && stands.moves === moves && stands.at === token.ref.at) {
									decorations.push(Decoration.inline(token.from, token.to, { class: "move-ref-current" }));
								}
								if (broken) decorations.push(Decoration.inline(token.from, token.to, { class: "move-ref-broken" }));
							}
						}
						return false;
					});
					return decorations.length ? DecorationSet.create(state.doc, decorations) : null;
				}
			}
		})];
	}
})
