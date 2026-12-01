// The "Insert moves" panel making a line on one of the card's boards
// (MoveRefDialog writes it, the boards read it). `boardId` is the board it
// is on, null while no panel is open; `from` the ply of the board's line
// the moves leave it at; `moves` those played so far. The board hands back
// `onMove(san, { from, ply })`, a move made after the first `ply` of them
// (or, on its own line at ply `from`, the first of a line starting there),
// and a click on another board `onPick(id)`. `waiting` is the board's answer
// that it is open in its editor and cannot record yet.
// One panel is open at a time, so there is one recording.
export const moveRecording = $state({
	boardId: null,
	from: 0,
	moves: [],
	waiting: false,
	onMove: null,
	onPick: null
});

export const stopRecording = () => Object.assign(moveRecording, {
	boardId: null,
	from: 0,
	moves: [],
	waiting: false,
	onMove: null,
	onPick: null
});
