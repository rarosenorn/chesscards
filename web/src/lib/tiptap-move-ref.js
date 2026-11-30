import { Mark, mergeAttributes } from "@tiptap/core"
import { looseChess, moveLabel, replayMoves } from "./board-utils.js"

// A move written in a card's text, wired to one of the card's boards: click it
// and that board plays it. What the mark stores is where the move sits, not
// what it says — `board` is the card-wide board number (front then back, the
// numbers in the strip above each board), `from` the ply of that board's own
// line the move leaves it at, `moves` the aside's own moves from there (empty
// for a move already on the line), and `at` which of them this token is.
//
// Every token of one aside carries the same branch, so a click anywhere in it
// plays the whole aside and stops on the move that was clicked — and an aside
// is edited as a unit, since its tokens would otherwise drift apart.
export const MoveRef = Mark.create({
	name: "moveRef",
	// a move is a closed thing: typing against its edge writes ordinary text
	inclusive: false,
	// tokens of the same aside differ by `at`, so PM never merges them; this
	// only stops two identical tokens written side by side from fusing
	spanning: false,

	addAttributes() {
		return {
			board: {
				default: 1,
				parseHTML: el => Number(el.getAttribute("data-move-ref")) || 1,
				renderHTML: attrs => ({ "data-move-ref": attrs.board })
			},
			from: {
				default: 0,
				parseHTML: el => Number(el.getAttribute("data-from")) || 0,
				renderHTML: attrs => ({ "data-from": attrs.from })
			},
			// space-separated SAN, the way the moves read; empty for a token
			// that only names a ply of the board's own line
			moves: {
				default: "",
				parseHTML: el => el.getAttribute("data-moves") ?? "",
				renderHTML: attrs => ({ "data-moves": attrs.moves })
			},
			at: {
				default: 0,
				parseHTML: el => Number(el.getAttribute("data-at")) || 0,
				renderHTML: attrs => ({ "data-at": attrs.at })
			}
		}
	},

	parseHTML() {
		return [{ tag: "span[data-move-ref]" }]
	},

	renderHTML({ HTMLAttributes }) {
		return ["span", mergeAttributes(HTMLAttributes, { class: "move-ref" }), 0]
	}
})

// The token each board is standing on, marked in the text: same board, same
// branch, same ply. An aside is not listed in the move line under the board —
// the text it was written in is where it reads — so this is what says where
// the board is while one is being followed, and it marks a plain reference to
// the line just as well.
//
// `cardBoards`, the card's boards in reading order, marks as broken the moves
// that no longer play on theirs (its line changed under them) and the lines
// that no longer read as one (readsAsLine): they read as plain text and take
// no click.
export const markMoveRefs = (root, boards, cardBoards = null) => {
	if (!root) return;
	const plays = new Map();
	const lines = [];
	let previous = null;
	for (const token of root.querySelectorAll("[data-move-ref]")) {
		const at = boards[Number(token.dataset.moveRef)];
		token.classList.toggle("current", !!at
			&& Number(token.dataset.from) === at.from
			&& (token.dataset.moves ?? "") === at.moves
			&& Number(token.dataset.at) === at.at);
		const key = `${token.dataset.moveRef} ${Number(token.dataset.from) || 0} ${token.dataset.moves ?? ""}`;
		if (previous?.key === key && onlySpaceBetween(previous.token, token)) lines.at(-1).push(token);
		else lines.push([token]);
		previous = { key, token };
	}
	if (!cardBoards) return;
	for (const line of lines) {
		const ref = { board: Number(line[0].dataset.moveRef), from: Number(line[0].dataset.from) || 0, moves: line[0].dataset.moves ?? "" };
		const key = `${ref.board} ${ref.from} ${ref.moves}`;
		if (!plays.has(key)) plays.set(key, refPlays(cardBoards, ref));
		const broken = !plays.get(key) || !readsAsLine(
			line.map(token => ({ text: token.textContent, at: Number(token.dataset.at) || 0, moves: ref.moves })),
			textBefore(line[0])
		);
		for (const token of line) token.classList.toggle("broken", broken);
	}
}

// the text of the paragraph a token is in, from its start up to the token
const blockOf = el => el.closest("p, li, h1, h2, h3, h4, h5, h6, blockquote") ?? el.parentElement;
const textBefore = token => {
	const range = document.createRange();
	range.setStart(blockOf(token), 0);
	range.setEndBefore(token);
	return range.toString();
}

// two moves of one line written one after the other in the same paragraph,
// nothing but spaces between them, however either is wrapped (a bold line)
const onlySpaceBetween = (a, b) => {
	if (blockOf(a) !== blockOf(b)) return false;
	const range = document.createRange();
	range.setStartAfter(a);
	range.setEndBefore(b);
	return !range.toString().trim();
}

// Whether the moves of one line, as written in order ({ text, at, moves }),
// still read as a line: the first carries its move number ("4.Ng5", "4…Nd5")
// or is the line's own first move, written straight after the board's own
// move it follows ("2.Nf3 Nf6", the 2.Nf3 the board's, in `before`, the text
// ahead of it), and none is missing between them. Taking a move out of a line
// can leave it reading wrong — a Black move opening it with no number, or
// "4.Ng5 5.d4" with Black's 4th gone — and a line that reads wrong is no line
// to play. A line written from after unwritten moves ("after 7…b6 8.Nc3")
// reads fine.
export const readsAsLine = (written, before = null) => {
	if (written.length === 0 || !written[0].moves) return true;
	const opens = /^\d+\s*(\.|…)/.test(written[0].text)
		|| (written[0].at === 1 && (before == null || /\d+\.\s*[^\s.…]+\s+$/.test(before)));
	return opens && written.every((token, i) => i === 0 || token.at === written[i - 1].at + 1);
}

// Whether a written move still plays on its board: the board is there, its
// line reaches the ply the move leaves it at, and the move's line plays from
// there. `boards` are the card's boards in reading order.
// Remembered by board and line, since the editors ask on every keystroke and
// a line is replayed move by move.
const playsSeen = new Map();
export const refPlays = (boards, { board, from, moves }) => {
	const target = boards[board - 1];
	if (!target) return false;
	const list = (Array.isArray(moves) ? moves.join(" ") : moves ?? "").trim();
	const key = `${target.fen}|${(target.moves ?? []).join(" ")}|${from}|${list}`;
	if (playsSeen.has(key)) return playsSeen.get(key);
	const replay = replayMoves({ fen: target.fen, moves: target.moves ?? [] });
	const plays = from <= replay.moveInfos.length && (!list || !parseAside(replay.fens[from], list).error);
	if (playsSeen.size > 2000) playsSeen.clear();
	playsSeen.set(key, plays);
	return plays;
}

// the boards of a card's sides, in the order the card numbers them
export const sideBoards = (...sides) => sides.flatMap(side =>
	(side ?? []).flatMap(block => block.type === "chessboards" ? block.content : []));

// The lines the text writes off a board's own line, once each and in reading
// order — what Shift+arrows step between. `start` is the first of its moves
// the text writes: where the line opens. It steps back one further, to the
// position that move is played in, and no more (moves played ahead of it
// without being written are not stops). A reference to a
// move of the line itself is not one: the line is already stepped with the
// plain arrows.
export const moveRefLines = (root, board) => {
	const lines = [];
	const seen = new Map();
	for (const token of root?.querySelectorAll(`[data-move-ref="${board}"]`) ?? []) {
		const moves = token.dataset.moves ?? "";
		if (!moves || token.classList.contains("broken")) continue;
		const key = `${token.dataset.from} ${moves}`;
		const at = Math.max(Number(token.dataset.at) || 1, 1);
		if (seen.has(key)) {
			seen.get(key).start = Math.min(seen.get(key).start, at);
			continue;
		}
		const entry = { from: Number(token.dataset.from) || 0, moves: moves.split(" "), start: at };
		seen.set(key, entry);
		lines.push(entry);
	}
	return lines;
}

// what a click on a rendered token asks of its board
export const parseMoveRef = el => {
	const board = Number(el.dataset.moveRef);
	if (!board || el.classList?.contains("broken")) return null;
	return {
		board,
		from: Number(el.dataset.from) || 0,
		moves: (el.dataset.moves ?? "").split(" ").filter(Boolean),
		at: Number(el.dataset.at) || 0
	};
}

// "5...Nf6", "5.", "6" — a move number the author typed or pasted along with
// the move; the aside is stored as moves alone and numbered from the position
// it branches at, so a line copied out of a book works as it was written. A
// number is one only with its dots, or standing alone: "0-0" is castling.
// Trailing !? go the same way: they are the writer's opinion of the move, and
// chess.js refuses a move wearing more than one of them.
export const cleanMoveToken = token => token.replace(/^\d+\s*(\.+|…)/, "").replace(/^\d+$/, "").replace(/[!?]+$/, "");

// The moves of an aside, played from `fen`. Returns them normalized (chess.js's
// own SAN, so "0-0" is stored as "O-O") with the info each needs to be
// numbered, or the first move that does not play.
export const parseAside = (fen, text) => {
	const sans = text.trim().split(/\s+/).map(cleanMoveToken).filter(Boolean);
	const moves = [];
	const infos = [];
	let current = fen;
	for (const san of sans) {
		try {
			const chess = looseChess(current);
			const color = chess.turn();
			const number = chess.moveNumber();
			const move = chess.move(san);
			moves.push(move.san);
			infos.push({ san: move.san, color, number });
			current = chess.fen();
		} catch {
			return { moves, infos, error: san };
		}
	}
	return { moves, infos, error: null };
}

// The moves as they go into the document: one marked token per move, ordinary
// spaces between them, so each move is its own click target and the run still
// reads as a sentence does.
//
// `line` is the board's own moves, and however far the written ones simply
// follow it, they ARE it: the board already plays them and its move line
// already names them, so they are written as ordinary prose — nothing to
// click, nothing to go to. The aside starts where the two part company, and
// only that part becomes moves you can play. The move reaching the position
// it branches at gets no token: an aside opens on its own first move.
//
// `hidden` counts moves the aside must be played through but that the text
// does not write out: prose says "after 7...b6 8.Nc3" about a position the
// answer's own move leads to, and that move has to be made for the rest to
// mean anything. They belong to the aside, they just get no token.
export const moveRefContent = ({ board, from, moves, infos, line = [], hidden = 0 }) => {
	let shared = 0;
	while (shared < moves.length && line[from + shared] === moves[shared]) shared += 1;
	const branch = moves.slice(shared).join(" ");
	return infos.flatMap((info, i) => i < hidden ? [] : [
		...(i > hidden ? [{ type: "text", text: " " }] : []),
		{
			type: "text",
			text: moveLabel(info, i - hidden),
			...(i < shared ? {} : {
				marks: [{
					type: "moveRef",
					attrs: { board, from: from + shared, moves: branch, at: i - shared + 1 }
				}]
			})
		}
	]);
}
