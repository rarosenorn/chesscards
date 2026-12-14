// a card with the shape the problem shows up on: a paragraph long enough to
// wrap, over a pair of boards that hold the card at its full width
const sampleText = (...paragraphs) => ({
	type: "text",
	content: { type: "doc", content: paragraphs.map(text => ({ type: "paragraph", content: [{ type: "text", text }] })) }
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

// a question over one board with a long answer under it: the line length
// the card's width gives
export const longTextCard = {
	front: [
		sampleText("(Ending 72) How to draw as Black from this position?"),
		{
			type: "chessboards",
			content: [
				{ fen: "K7/1R6/8/6kp/8/8/8/8 b - - 0 1", moves: [], annotations: {}, orientation: "w" }
			]
		}
	],
	back: [
		sampleText(
			"White needs to control the black pawn's promotion square with both their rook and king, so that when the pawn promotes, the rook can capture without being recaptured by the black king.",
			"The method used to figure out if Black can draw is to count the tempi it takes for White to control the promotion square with both the rook and king, and the tempi it takes for Black to control the promotion square with their king and get the pawn to it. If Black needs fewer tempi, Black draws; if the tempi are equal, Black draws with the move."
		)
	]
};

// the cards /carddesign shows, each a kind of content
export const sampleCards = [
	{ id: "long-text", name: "One board, long text", card: longTextCard },
	{ id: "one-board", name: "One board", card: loneBoardCard },
	{ id: "two-boards", name: "Two boards", card: sampleCard },
	{
		id: "text-only", name: "Text only", card: {
			front: [sampleText("Name opening principles for the first ten moves.")],
			back: longTextCard.back
		}
	}
];
