// Moves written in card text were marks (tiptap-move-ref.js); they are now
// lines of moves in braces, kept as text (src/lib/move-lines.js). This turns
// every card's marks into lines:
//
//   - a run of marked moves of one line becomes {…}, every move it plays
//     written out from where it leaves its board's line (a move that used to
//     play unseen first, "after 4.cxd4", now writes those moves too);
//   - a line that only an annotation separates from the line it continues,
//     "4…Qh4? 5.g3", becomes one line, {4...Qh4? 5.g3};
//   - the board's number goes in front only when the line is not for the
//     text's default board (the nearest above in reading order, or the first
//     below).
//
// Each line written is checked by the card's own reading of it, and must play
// the same moves from the same place on the same board.
//
// Dry run by default: writes a backup of every card it would change and a
// preview of each change to the given folder. --apply writes the cards.
//   node scripts/migrate-move-lines.mjs ../scratch/move-lines [--apply]

import "dotenv/config"
import fs from "node:fs"
import path from "node:path"
import pg from "pg"
import { replayMoves, looseChess } from "../src/lib/board-utils.js"
import { resolveLine, numberedBoards, defaultBoard } from "../src/lib/move-lines.js"

const [outDir, flag] = process.argv.slice(2);
if (!outDir) {
	console.error("usage: node scripts/migrate-move-lines.mjs <out-dir> [--apply]");
	process.exit(1);
}
const apply = flag === "--apply";
fs.mkdirSync(outDir, { recursive: true });

const refOf = node => node.marks?.find(mark => mark.type === "moveRef")?.attrs ?? null;
const otherMarks = node => (node.marks ?? []).filter(mark => mark.type !== "moveRef");
const GLYPH_GAP = /^\s*([!?]{1,2})?\s*$/;

// a line's text from where it starts, with each move's annotation after it
const writeLine = (line, boards, fallback) => {
	const board = boards[line.board - 1];
	const replay = replayMoves({ fen: board.fen, moves: board.moves ?? [] });
	if (line.from > replay.moveInfos.length) return null;
	const chess = looseChess(replay.fens[line.from]);
	const words = [];
	for (const [i, san] of line.moves.slice(0, line.lastAt).entries()) {
		const color = chess.turn();
		const number = chess.moveNumber();
		let move;
		try {
			move = chess.move(san);
		} catch {
			return null;
		}
		words.push((color === "w" ? `${number}.` : i === 0 ? `${number}...` : "") + move.san + (line.glyphs[i] ?? ""));
	}
	return `{${line.board !== fallback ? `${line.board} ` : ""}${words.join(" ")}}`;
}

const report = { cards: 0, lines: 0, merged: 0, named: 0, unseen: 0, problems: [] };

// one inline run (a paragraph's content) with its marked moves made lines
const convertInline = (content, ctx, where) => {
	const out = [];
	let line = null;
	let gap = [];
	const close = () => {
		if (!line) return;
		const source = writeLine(line, ctx.boards, ctx.fallback);
		const check = source && resolveLine(source.slice(1, -1), ctx.boards, ctx.fallback);
		const same = check && !check.error && check.board === line.board && check.from === line.from
			&& check.moves.join(" ") === line.moves.slice(0, line.lastAt).join(" ");
		if (!same) {
			report.problems.push(`${where}: ${line.texts.join(" ")} -> ${source ?? "(no text)"} ${check?.error ? `(${check.error.message})` : ""}`);
			out.push(...line.nodes);
		} else {
			report.lines += 1;
			if (line.board !== ctx.fallback) report.named += 1;
			if (line.firstAt > 1) report.unseen += 1;
			out.push({ type: "text", text: source, ...(line.marks.length ? { marks: line.marks } : {}) });
		}
		line = null;
	}
	for (const node of content) {
		const ref = node.type === "text" ? refOf(node) : null;
		if (!ref) {
			if (line) gap.push(node);
			else out.push(node);
			continue;
		}
		const moves = (ref.moves ?? "").split(" ").filter(Boolean);
		const gapText = gap.map(n => n.text ?? "￼").join("");
		const glyph = GLYPH_GAP.exec(gapText);
		const joins = line && moves.length && glyph && gap.every(n => n.type === "text")
			&& ref.board === line.board && ref.from === line.from && ref.at === line.lastAt + 1
			&& moves.slice(0, line.lastAt).join(" ") === line.moves.slice(0, line.lastAt).join(" ");
		if (joins) {
			if (glyph[1]) {
				line.glyphs[line.lastAt - 1] = glyph[1];
				if (gapText.trim()) report.merged += 1;
			}
			line.moves = moves;
			line.lastAt = ref.at;
			line.nodes.push(...gap, node);
			line.texts.push(node.text);
			gap = [];
			continue;
		}
		close();
		out.push(...gap);
		gap = [];
		if (!moves.length) {
			report.problems.push(`${where}: a move naming its board's own line, left as text: ${node.text}`);
			out.push({ type: "text", text: node.text, ...(otherMarks(node).length ? { marks: otherMarks(node) } : {}) });
			continue;
		}
		line = { board: ref.board, from: ref.from, moves, firstAt: ref.at, lastAt: ref.at, glyphs: {}, nodes: [node], texts: [node.text], marks: otherMarks(node) };
	}
	close();
	out.push(...gap);
	return out;
}

const convertDoc = (doc, ctx, where) => {
	let changed = false;
	const walk = node => {
		if (!Array.isArray(node.content)) return node;
		if (node.content.some(child => child.type === "text" && refOf(child))) {
			changed = true;
			return { ...node, content: convertInline(node.content, ctx, where) };
		}
		return { ...node, content: node.content.map(walk) };
	}
	const result = walk(doc);
	return changed ? result : null;
}

const boardsIn = blocks => (blocks ?? []).reduce((n, block) => n + (block.type === "chessboards" ? block.content.length : 0), 0);

const client = new pg.Client();
await client.connect();
const { rows } = await client.query("select id, front, back from cards where front::text like '%moveRef%' or back::text like '%moveRef%'");
const backup = [];
const preview = [];
for (const card of rows) {
	const boards = numberedBoards(card.front, card.back);
	const sides = { front: card.front, back: card.back };
	const next = {};
	let changed = false;
	for (const [name, blocks] of Object.entries(sides)) {
		const offset = name === "back" ? boardsIn(card.front) : 0;
		next[name] = (blocks ?? null) && blocks.map((block, index) => {
			if (block.type !== "text") return block;
			const before = offset + boardsIn(blocks.slice(0, index));
			const doc = convertDoc(block.content, { boards, fallback: defaultBoard(before, boards.length) }, `${card.id} ${name}`);
			if (!doc) return block;
			changed = true;
			return { ...block, content: doc };
		});
	}
	if (!changed) continue;
	report.cards += 1;
	backup.push({ id: card.id, front: card.front, back: card.back });
	preview.push({ id: card.id, front: next.front, back: next.back });
	if (apply) await client.query("update cards set front = $2, back = $3 where id = $1", [card.id, JSON.stringify(next.front), JSON.stringify(next.back)]);
}
await client.end();

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
fs.writeFileSync(path.join(outDir, `backup-${stamp}.json`), JSON.stringify(backup));
fs.writeFileSync(path.join(outDir, `preview-${stamp}.json`), JSON.stringify(preview, null, 1));
console.log(JSON.stringify({ ...report, problems: report.problems.length, applied: apply }, null, 1));
if (report.problems.length) console.log(report.problems.join("\n"));
