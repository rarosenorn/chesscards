// User board preferences. Allowed values mirror exactly what ships: the piece
// sprites in static/chessboard-assets/pieces/, the themes defined in
// cm-chessboard's assets/chessboard.css and in board-themes.css, and
// cm-chessboard's BORDER_TYPE values.
const PIECE_SETS = ["merida-alt", "merida", "standard", "mpchess", "fantasy"];
const BOARD_THEMES = ["default", "chessboard-js", "chess-club", "wood", "meadow", "green", "slate", "blue", "ocean", "lavender", "black-and-white", "olive"];
// themes drawn from a picture of a whole board (static/chessboard-assets/boards/)
// rather than two colors; board-themes.css paints it behind the squares
const BOARD_TEXTURES = { wood: "wood.jpg", olive: "olive.jpg" };
// black: the app's own dark border (cm-chessboard border "none");
// frame: cm-chessboard's wide border with coordinates in it;
// none: no border at all
const BORDER_TYPES = ["black", "frame", "none"];
const ANIMATION_DURATIONS = [300, 150, 0];
// coordinates in the theme's own colors, in high contrast (board-themes.css), or none
const COORDINATE_STYLES = ["show", "contrast", "hide"];
// the last move's tint: on the position a board opens on, on every position
// stepped to too, or never
const HIGHLIGHT_STYLES = ["open", "every", "never"];

const DEFAULT_BOARD_PREFS = {
	pieceSet: "merida-alt",
	boardTheme: "default",
	borderType: "black",
	showCoordinates: true,
	contrastCoordinates: false,
	highlightLastMove: true,
	highlightEveryMove: false,
	animationDuration: 150
};

// The picture a texture theme's CSS fills the board with (url(#board-texture-wood)):
// an SVG pattern stretched over the board, added to the page the first time a
// board uses that theme, so no page loads a picture it doesn't show.
const SVG_NS = "http://www.w3.org/2000/svg";
const ensureBoardTexture = theme => {
	const file = BOARD_TEXTURES[theme];
	if (!file || typeof document === "undefined" || document.getElementById(`board-texture-${theme}`)) return;
	let host = document.getElementById("board-textures");
	if (!host) {
		host = document.createElementNS(SVG_NS, "svg");
		host.id = "board-textures";
		host.setAttribute("aria-hidden", "true");
		host.style.cssText = "position: absolute; width: 0; height: 0; overflow: hidden";
		document.body.append(host);
	}
	const pattern = document.createElementNS(SVG_NS, "pattern");
	pattern.id = `board-texture-${theme}`;
	pattern.setAttribute("patternContentUnits", "objectBoundingBox");
	pattern.setAttribute("width", "1");
	pattern.setAttribute("height", "1");
	const image = document.createElementNS(SVG_NS, "image");
	image.setAttribute("href", `/chessboard-assets/boards/${file}`);
	image.setAttribute("width", "1");
	image.setAttribute("height", "1");
	image.setAttribute("preserveAspectRatio", "none");
	pattern.append(image);
	host.append(pattern);
};

// style fragment for the cm-chessboard constructor; every board is built with
// it, so it also makes sure a texture theme's picture is on the page
const boardStyleProps = prefs => {
	ensureBoardTexture(prefs.boardTheme);
	return {
		cssClass: prefs.boardTheme + (prefs.contrastCoordinates ? " contrast-coordinates" : ""),
		borderType: prefs.borderType === "frame" ? "frame" : "none",
		showCoordinates: prefs.showCoordinates,
		animationDuration: prefs.animationDuration,
		pieces: { file: `pieces/${prefs.pieceSet}.svg` }
	};
};

// the black option is drawn by the app, not cm-chessboard
const hasBlackBorder = prefs => prefs.borderType === "black";

// cm-chessboard inlines the piece sprite into one page-wide div and only ever
// checks that the div exists — not which file filled it — and the div outlives
// client-side navigation. Wrap board construction: drop a cache built from
// another piece set first, stamp the fresh one after.
const withSpriteCache = (pieceSet, createBoard) => {
	const cached = document.getElementById("cm-chessboard-sprite");
	if (cached && cached.dataset.pieceSet !== pieceSet) cached.remove();
	const board = createBoard();
	const fresh = document.getElementById("cm-chessboard-sprite");
	if (fresh) fresh.dataset.pieceSet = pieceSet;
	return board;
};

export { PIECE_SETS, BOARD_THEMES, BOARD_TEXTURES, BORDER_TYPES, ANIMATION_DURATIONS, COORDINATE_STYLES, HIGHLIGHT_STYLES, DEFAULT_BOARD_PREFS, boardStyleProps, hasBlackBorder, withSpriteCache }
