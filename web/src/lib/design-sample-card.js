// a card with the shape the problem shows up on: a paragraph long enough to
// wrap, over a pair of boards that hold the card at its full width
const sampleText = paragraph => ({
	type: "text",
	content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: paragraph }] }] }
});

export const sampleCard = {
	front: [
		sampleText("In Anastasia's mate, a king is on the edge of the board. It has a friendly pawn or rook blocking its flight square orthogonally towards the center. An opponent knight is 3 squares from the king in the same direction, controlling the kings 2 diagonal flight squares."),
		{
			type: "chessboards",
			content: [
				{ fen: "r4rk1/ppp2ppp/2bp4/3Nn3/4P3/3B3R/PPP2qPP/R2Q3K w - - 2 18", moves: [], annotations: {}, orientation: "w" },
				{ fen: "5r2/5Nqp/p5k1/1p6/2p5/P1P5/1P3PPP/5RK1 w - - 0 1", moves: [], annotations: {}, orientation: "w" }
			]
		}
	],
	back: []
};

// the shape most study cards take: a question over one board
export const loneBoardCard = {
	front: [
		sampleText("White to move. Where does the knight go to set up Anastasia's mate?"),
		{
			type: "chessboards",
			content: [
				{ fen: "r4rk1/ppp2ppp/2bp4/3Nn3/4P3/3B3R/PPP2qPP/R2Q3K w - - 2 18", moves: [], annotations: {}, orientation: "w" }
			]
		}
	],
	back: []
};
