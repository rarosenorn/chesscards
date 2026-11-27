// The "Insert moves" panel recording an aside on one of the card's boards
// (MoveRefDialog writes it, the boards read it). `boardId` is the board it
// is on, null while no panel is open; `from` the ply of the board's line
// the moves leave it at; `moves` those that play so far; `blocked` set while
// the field holds a move that does not play, when the board takes none.
// The board hands back `onMove(san, ply)`, a move made after the first
// `ply` of them, and a click on another board `onPick(id)`. `waiting` is the
// board's answer that it is open in its editor and cannot record yet.
// One panel is open at a time, so there is one recording.
export const moveRecording = $state({
	boardId: null,
	from: 0,
	moves: [],
	blocked: false,
	waiting: false,
	onMove: null,
	onPick: null
});

export const stopRecording = () => Object.assign(moveRecording, {
	boardId: null,
	from: 0,
	moves: [],
	blocked: false,
	waiting: false,
	onMove: null,
	onPick: null
});
