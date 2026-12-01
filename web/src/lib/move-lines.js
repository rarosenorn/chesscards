import { replayMoves, moveLabel, looseChess } from "./board-utils.js"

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
// It is written exactly: every White move carries its number, a Black move
// only when it opens the line ("4...Nd5", "4… Nd5" too), each move one that
// plays. An annotation may follow a move ("4...Qh4?"), and a number may stand
// apart from its move ("4. Ng5"). Anything else is not a line: the editor
// underlines it in red, and the card shows its text plain.

export const LINE = /\{([^{}\n]*)\}/g;

const NUMBERED = /^(\d+)(\.\.\.|…|\.)(.*)$/;
const NUMBER_ALONE = /^\d+(\.\.\.|…|\.)$/;
const GLYPH = /(!!|\?\?|!\?|\?!|!|\?)$/;
const NAMED = /^\s*(\d+)\s+(?=\d+\s*(\.\.\.|…|\.))/;

// a body's moves as written: { number, black, san, glyph, offset, length }
const tokenize = (body, start) => {
	const words = [...body.slice(start).matchAll(/\S+/g)].map(m => ({ text: m[0], offset: start + m.index }));
	const tokens = [];
	for (let i = 0; i < words.length; i++) {
		let { text, offset } = words[i];
		let length = text.length;
		if (NUMBER_ALONE.test(text) && i + 1 < words.length) {
			const next = words[++i];
			length = next.offset + next.text.length - offset;
			text += next.text;
		}
		const numbered = NUMBERED.exec(text);
		const rest = numbered ? numbered[3] : text;
		const glyph = GLYPH.exec(rest)?.[0] ?? "";
		tokens.push({
			number: numbered ? Number(numbered[1]) : null,
			black: numbered ? numbered[2] !== "." : null,
			san: glyph ? rest.slice(0, -glyph.length) : rest,
			glyph,
			offset,
			length
		});
	}
	return tokens;
}

const fail = (offset, message) => ({ error: { offset, message } });

// The board a line goes to by default, for text with `before` boards ahead
// of it in reading order: the nearest above, or the first below. null on a
// card without boards.
export const defaultBoard = (before, total) => total > 0 ? Math.min(Math.max(before, 1), total) : null;

// A line's body checked and played: { board, from, moves, labels } — the
// board's number, the ply of its own line the line leaves it at, the moves
// as chess.js writes them, and each move as the card shows it with where it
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
	const named = NAMED.exec(body);
	const number = named ? Number(named[1]) : fallback;
	const board = boards.find(b => b.number === number);
	if (!board) return fail(0, named ? `The card has no board ${number}` : "The card has no board");
	const tokens = tokenize(body, named ? named[0].length : 0);
	if (tokens.length === 0) return fail(0, "No moves");
	const first = tokens[0];
	if (first.number == null) return fail(first.offset, "The first move needs its number");
	const replay = replayMoves({ fen: board.fen, moves: board.moves ?? [] });
	const turn = first.black ? "b" : "w";
	const from = replay.fens.findIndex(fen => {
		const fields = fen.trim().split(/\s+/);
		return fields[1] === turn && Number(fields[5]) === first.number;
	});
	if (from < 0) return fail(first.offset, `Board ${board.number}'s line has no move ${first.number}${first.black ? "..." : "."}`);
	let chess;
	try {
		chess = looseChess(replay.fens[from]);
	} catch {
		return fail(0, `Board ${board.number} has a position no line can be played from`);
	}
	const moves = [];
	const labels = [];
	for (const [i, token] of tokens.entries()) {
		const color = chess.turn();
		const moveNumber = chess.moveNumber();
		const numbered = color === "w" || i === 0;
		const written = token.number == null ? "" : `${token.number}${token.black ? "..." : "."}`;
		const wanted = numbered ? `${moveNumber}${color === "b" ? "..." : "."}` : "";
		if (written !== wanted) {
			return fail(token.offset, wanted ? `${token.san} needs ${wanted} before it` : `${token.san} takes no number here`);
		}
		let move;
		try {
			move = chess.move(token.san);
		} catch {
			return fail(token.offset, `${token.san} cannot be played here`);
		}
		moves.push(move.san);
		labels.push({ text: moveLabel({ san: move.san, color, number: moveNumber }, i) + token.glyph, offset: token.offset, length: token.length });
	}
	return { board: board.number, from, moves, labels, error: null };
}

// The text of a line, as it is typed: {4...Nd5 5.Nxd5}, and {2 4...Nd5}
// when it is for another board than the text's default one. `fen` is the
// position its moves start from.
export const lineText = ({ board, fen, moves, fallback }) => {
	const chess = looseChess(fen);
	const words = moves.map((san, i) => {
		const color = chess.turn();
		const number = chess.moveNumber();
		const move = chess.move(san);
		return color === "w" ? `${number}.${move.san}` : i === 0 ? `${number}...${move.san}` : move.san;
	});
	return `{${board !== fallback ? `${board} ` : ""}${words.join(" ")}}`;
}

// what the inside of a line reads as text, without its board's number: what
// a line that does not play shows, and what lists of cards show of one
export const lineBodyText = body => body.replace(NAMED, "").trim();

// a card's lines read as text, braces and board numbers gone (the Cards list)
export const plainLines = text => text.replace(LINE, (_, body) => lineBodyText(body));

// --- cards: lines into clickable moves --------------------------------------

// The card's boards numbered as the card numbers them, front then back.
export const numberedBoards = (...sides) => sides
	.flatMap(side => (side ?? []).flatMap(block => block.type === "chessboards" ? block.content : []))
	.map((board, i) => ({ number: i + 1, fen: board.fen, moves: board.moves ?? [] }));

// A text block's document with its lines made into the moves the card shows:
// each move its own span, marked as a move (tiptap-move-ref.js) so study and
// browse play it on a click. A line that does not play is left as its text,
// without the braces. `ctx` is { boards, fallback } (numberedBoards and the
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
			const plain = lineBodyText(match[1]);
			if (plain) out.push(text(plain, marks));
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
