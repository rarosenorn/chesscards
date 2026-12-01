import { replayMoves, moveLabel, looseChess } from "./board-utils.js"
import { ttGenerateText } from "./tiptap-utility.js"

// A line of moves written in a card's text, between braces: {4...Nd5 5.Nxd5
// Qxd5}. The editor keeps it as that text; the card shows its moves, blue,
// each a click that plays the line to it on the board.
//
// A line stands alone. It plays on the board it names — {2 4...Nd5} is board
// 2 — or by default on the nearest board above it in the card's reading order
// (the front, then the back), or with none above, the first below. It starts
// from the position on that board's own line that its first move's number
// names: "4." is White's 4th, "4..." Black's. The position before its first
// move belongs to the line, so the board can step back to it.
//
// It is written one way only, the way Insert moves writes it: each move in
// standard notation (O-O, Nf3+, e8=Q, Qxf7#), every White move with its
// number, a Black move only when it opens the line ("4...Nd5"), one space
// between moves and none after a number or inside the braces, and the
// board's number, with one space after it, only when the line is not for
// the text's default board. The one freedom is an annotation straight after
// a move ("4...Qh4?"). Anything else is not a line: the editor underlines it
// in red from where it goes wrong, and the card shows it as it was written,
// braces and all.

// a line is on one line of text: a break (an inline atom, ￼ in the text the
// editor and the card read) inside the braces makes it none
export const LINE = /\{([^{}\n￼]*)\}/g;

// the annotation a move may carry, straight after it
const GLYPH = /(!!|\?\?|!\?|\?!|!|\?)$/;
// a move's number as it might be written, "4." "4..." "4…": read loosely to
// find where the line starts, then held to the one spelling
const NUMBER = /^(\d+)(\.\.\.|…|\.\.|\.)/;
// the board's number, for reading a line's text without it
const NAMED = /^\s*(\d+)\s+(?=\d+\s*(\.\.\.|…|\.))/;

const fail = (offset, message) => ({ error: { offset, message } });

// The board a line goes to by default, for text with `before` boards ahead
// of it in reading order: the nearest above, or the first below. null on a
// card without boards.
export const defaultBoard = (before, total) => total > 0 ? Math.min(Math.max(before, 1), total) : null;

// A line's body checked and played: { board, from, moves, glyphs, labels } —
// the board's number, the ply of its own line the line leaves it at, the
// moves as chess.js writes them, each one's annotation ("" for none), and
// each move as the card shows it with where it
// was written ({ text, offset, length }) — or { error: { offset, message } },
// the offset where it stops being a line. `boards` are the card's boards,
// each with its `number`. Remembered: the editor asks on every keystroke.
const seen = new Map();
export const resolveLine = (body, boards, fallback) => {
	const key = `${body}|${fallback}|${boards.map(b => `${b.number}:${b.fen}:${(b.moves ?? []).join(" ")}`).join("|")}`;
	if (!seen.has(key)) {
		if (seen.size > 2000) seen.clear();
		seen.set(key, playLine(body, boards, fallback));
	}
	return seen.get(key);
}

const playLine = (body, boards, fallback) => {
	if (/^\s/.test(body)) return fail(0, "No space after {");
	const named = /^(\d+)(?= )/.exec(body);
	const number = named ? Number(named[1]) : fallback;
	if (named && named[1] !== String(number)) return fail(0, `Write board ${number}`);
	if (named && number === fallback) return fail(0, `Board ${number} is this text's board already: leave its number out`);
	const board = boards.find(b => b.number === number);
	if (!board) return fail(0, named ? `The card has no board ${number}` : "The card has no board");
	const start = named ? named[0].length + 1 : 0;
	if (start >= body.length) return fail(0, "No moves");
	let at = start;
	const words = body.slice(start).split(" ").map(text => {
		const word = { text, offset: at };
		at += text.length + 1;
		return word;
	});
	const gap = words.find(word => word.text === "");
	if (gap) return fail(Math.max(gap.offset - 1, 0), "One space between moves, none inside the braces");
	const first = NUMBER.exec(words[0].text);
	if (!first) return fail(words[0].offset, "The first move needs its number");
	const turn = first[2] === "." ? "w" : "b";
	const replay = replayMoves({ fen: board.fen, moves: board.moves ?? [] });
	const from = replay.fens.findIndex(fen => {
		const fields = fen.trim().split(/\s+/);
		return fields[1] === turn && Number(fields[5]) === Number(first[1]);
	});
	if (from < 0) return fail(words[0].offset, `Board ${board.number}'s line has no move ${first[1]}${turn === "b" ? "..." : "."}`);
	let chess;
	try {
		chess = looseChess(replay.fens[from]);
	} catch {
		return fail(0, `Board ${board.number} has a position no line can be played from`);
	}
	const moves = [];
	const glyphs = [];
	const labels = [];
	for (const [i, word] of words.entries()) {
		const color = chess.turn();
		const moveNumber = chess.moveNumber();
		const prefix = NUMBER.exec(word.text)?.[0] ?? "";
		const rest = word.text.slice(prefix.length);
		const glyph = GLYPH.exec(rest)?.[0] ?? "";
		const san = rest.slice(0, rest.length - glyph.length);
		if (!san) return fail(word.offset, prefix ? "No space after a move's number" : "No move here");
		let move;
		try {
			move = chess.move(san);
		} catch {
			return fail(word.offset, `${san} cannot be played here`);
		}
		const numbered = color === "w" || i === 0;
		const written = (numbered ? `${moveNumber}${color === "w" ? "." : "..."}` : "") + move.san + glyph;
		if (word.text !== written) return fail(word.offset, `Write it ${written}`);
		moves.push(move.san);
		glyphs.push(glyph);
		labels.push({ text: moveLabel({ san: move.san, color, number: moveNumber }, i) + glyph, offset: word.offset, length: word.text.length });
	}
	return { board: board.number, from, moves, glyphs, labels, error: null };
}

// A line's moves as they are written inside its braces: 4...Nd5 5.Nxd5.
// `fen` is the position they start from; `glyphs` each move's annotation, if
// any.
export const movesText = ({ fen, moves, glyphs = [] }) => {
	const chess = looseChess(fen);
	return moves.map((san, i) => {
		const color = chess.turn();
		const number = chess.moveNumber();
		const move = chess.move(san);
		const written = move.san + (glyphs[i] ?? "");
		return color === "w" ? `${number}.${written}` : i === 0 ? `${number}...${written}` : written;
	}).join(" ");
}

// The text of a line, as it is typed: {4...Nd5 5.Nxd5}, and {2 4...Nd5}
// when it is for another board than the text's default one.
export const lineText = ({ board, fen, moves, fallback, glyphs = [] }) =>
	`{${board !== fallback ? `${board} ` : ""}${movesText({ fen, moves, glyphs })}}`;

// what the inside of a line reads as text, without its board's number: what
// lists of cards show of one
export const lineBodyText = body => body.replace(NAMED, "").trim();

// A card's lines read as text (the Cards list): braces and board numbers
// gone — but, given the card's { boards, fallback } as `ctx`, one that does
// not play kept as it was written, as the card shows it. Search reads them
// all without.
export const plainLines = (text, ctx = null) => text.replace(LINE, (whole, body) =>
	ctx && resolveLine(body, ctx.boards, ctx.fallback).error ? whole : lineBodyText(body));

// What a list of cards shows of one: the first text on its front, its lines
// read as plainLines reads them against the card's boards; null with none.
export const frontLabel = (front, back) => {
	const boards = numberedBoards(front, back);
	let before = 0;
	for (const block of front ?? []) {
		if (block.type === "chessboards") before += block.content.length;
		if (block.type !== "text") continue;
		const text = plainLines(ttGenerateText(block.content), { boards, fallback: defaultBoard(before, boards.length) });
		if (text.length > 0) return text;
	}
	return null;
}

// A document with the move marks of before lines were text taken off, their
// words left as text: the editor has no such mark, and tiptap opens a document
// holding one as an empty one (an add-cards draft kept from back then).
export const withoutMoveMarks = doc => {
	if (!doc || typeof doc !== "object") return doc;
	const marks = doc.marks?.filter(mark => mark.type !== "moveRef");
	const { marks: _marks, ...rest } = doc;
	return {
		...rest,
		...(marks?.length ? { marks } : {}),
		...(Array.isArray(doc.content) ? { content: doc.content.map(withoutMoveMarks) } : {})
	};
}

// --- cards: lines into clickable moves --------------------------------------

// The card's boards numbered as the card numbers them, front then back; a
// board stored as its FEN alone (the oldest cards) is that position, no moves.
export const numberedBoards = (...sides) => sides
	.flatMap(side => (side ?? []).flatMap(block => block.type === "chessboards" ? block.content : []))
	.map((board, i) => typeof board === "string"
		? { number: i + 1, fen: board, moves: [] }
		: { number: i + 1, fen: board.fen, moves: board.moves ?? [] });

// The card-wide index (from 0) of the first board the arrow keys have
// something to step through on — moves of its own, or a line the card's text
// writes for it — or null when none has. Front then back, as the card
// numbers its boards; the back's text counts once `backShown`, its lines
// are not on the page before.
export const firstSteppableBoard = (front, back, backShown = true) => {
	const boards = numberedBoards(front, back);
	const steppable = new Set(boards.filter(b => b.moves.length > 0).map(b => b.number));
	let before = 0;
	const blocks = [...(front ?? []).map(block => ({ block })), ...(back ?? []).map(block => ({ block, onBack: true }))];
	for (const { block, onBack } of blocks) {
		if (block.type === "chessboards") before += block.content.length;
		if (block.type !== "text" || (onBack && !backShown)) continue;
		const fallback = defaultBoard(before, boards.length);
		for (const text of inlineTexts(block.content)) {
			for (const match of text.matchAll(LINE)) {
				const line = resolveLine(match[1], boards, fallback);
				if (!line.error) steppable.add(line.board);
			}
		}
	}
	return steppable.size > 0 ? Math.min(...steppable) - 1 : null;
}

// the text of each run of inline content in a document, an inline atom as ￼
const inlineTexts = doc => {
	const texts = [];
	const walk = node => {
		if (!Array.isArray(node?.content)) return;
		if (node.content.some(child => child.type === "text")) texts.push(node.content.map(child => child.type === "text" ? child.text : "￼").join(""));
		else node.content.forEach(walk);
	}
	walk(doc);
	return texts;
}

// A text block's document with its lines made into the moves the card shows:
// each move its own span, marked as a move (tiptap-move-ref.js) so study and
// browse play it on a click. A line that does not play is left as it was
// written. `ctx` is { boards, fallback } (numberedBoards and the
// block's defaultBoard).
export const withMoveLines = (doc, ctx) => {
	if (!doc) return doc;
	const walk = node => {
		if (!Array.isArray(node.content)) return node;
		const inline = node.content.some(child => child.type === "text");
		return { ...node, content: inline ? renderInline(node.content, ctx) : node.content.map(walk) };
	}
	return walk(doc);
}

const renderInline = (content, ctx) => {
	const spans = [];
	let at = 0;
	for (const node of content) {
		const length = node.type === "text" ? node.text.length : 1;
		spans.push({ node, start: at, end: at + length });
		at += length;
	}
	const full = content.map(node => node.type === "text" ? node.text : "￼").join("");
	if (!full.includes("{")) return content;
	const out = [];
	const take = (from, to) => {
		if (from >= to) return;
		for (const { node, start, end } of spans) {
			if (end <= from || start >= to) continue;
			if (node.type !== "text") {
				out.push(node);
				continue;
			}
			out.push({ ...node, text: node.text.slice(Math.max(from, start) - start, Math.min(to, end) - start) });
		}
	}
	const marksAt = pos => (spans.find(s => s.start <= pos && pos < s.end)?.node.marks ?? [])
		.filter(mark => mark.type !== "moveRef");
	const text = (t, marks) => ({ type: "text", text: t, ...(marks.length ? { marks } : {}) });
	let pos = 0;
	for (const match of full.matchAll(LINE)) {
		take(pos, match.index);
		pos = match.index + match[0].length;
		const marks = marksAt(match.index + 1);
		const line = ctx?.boards ? resolveLine(match[1], ctx.boards, ctx.fallback) : fail(0, "");
		if (line.error) {
			take(match.index, pos);
			continue;
		}
		line.labels.forEach((label, i) => {
			if (i > 0) out.push(text(" ", marks));
			out.push(text(label.text, [...marks, {
				type: "moveRef",
				attrs: { board: line.board, from: line.from, moves: line.moves.join(" "), at: i + 1 }
			}]));
		});
	}
	take(pos, full.length);
	return out;
}
