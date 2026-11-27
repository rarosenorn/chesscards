// A FEN with only the castling rights its position can hold: a right whose
// king or rook is off its home square goes. chess.js keeps such a right as
// given, then builds a castle off the board for that side and throws on
// every move it tries (a position set up from the start keeps its KQkq).
const HOMES = { K: ["e1", "h1"], Q: ["e1", "a1"], k: ["e8", "h8"], q: ["e8", "a8"] };

export const possibleCastling = fen => {
	if (typeof fen !== "string") return fen;
	const parts = fen.trim().split(/\s+/);
	if (!parts[2] || parts[2] === "-") return fen;
	const ranks = parts[0].split("/").map(rank => rank.replace(/[1-8]/g, n => ".".repeat(Number(n))));
	const at = square => ranks[8 - Number(square[1])]?.[square.charCodeAt(0) - 97];
	const kept = [...parts[2]].filter(flag => {
		const home = HOMES[flag];
		const white = flag === "K" || flag === "Q";
		return !!home && at(home[0]) === (white ? "K" : "k") && at(home[1]) === (white ? "R" : "r");
	}).join("") || "-";
	if (kept === parts[2]) return fen;
	parts[2] = kept;
	return parts.join(" ");
}
