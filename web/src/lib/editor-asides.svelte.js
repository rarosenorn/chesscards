// The card editors' sides: `edited` names the side whose document changed
// last ({ side, n }): a line of moves in the other side's text may name a
// board that just changed, so it is checked again.
export const editorAsides = $state({ edited: null });
