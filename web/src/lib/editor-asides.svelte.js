// The card editors' boards and the moves written in their text: `request` is
// a move clicked in the text, for the board with that id to play
// ({ id, from, moves, at, nonce }), and `at` where each board stands, by
// board id, so the editor can mark the move it is showing.
export const editorAsides = $state({ request: null, at: {} });
