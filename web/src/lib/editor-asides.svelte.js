// The card editors' boards and the moves written in their text: `request` is
// a move clicked in the text, for the board with that id to play
// ({ id, from, moves, at, nonce }), and `at` where each board stands, by
// board id, so the editor can mark the move it is showing. `edited` names the
// side whose document changed last ({ side, n }): a line in the other side's
// text may point at a board that just changed, so it checks its lines again.
export const editorAsides = $state({ request: null, at: {}, edited: null });
