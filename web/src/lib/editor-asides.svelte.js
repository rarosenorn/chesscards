// The card editors' boards and the lines of moves in their text: `request`
// is a move Ctrl+clicked in a line, for the board with that id to play
// ({ id, from, moves, at, nonce }). `edited` names the side whose document
// changed last ({ side, n }): a line in the other side's text may name a
// board that just changed, so it is checked again.
export const editorAsides = $state({ request: null, edited: null });
