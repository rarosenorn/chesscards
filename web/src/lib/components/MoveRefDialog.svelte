<script>
	import { onMount, onDestroy, untrack } from "svelte"
	import { replayMoves } from "$lib/board-utils.js"
	import { lineText } from "$lib/move-lines.js"
	import { moveRecording, stopRecording } from "$lib/move-recording.svelte.js"

	// Makes a new line of moves for the card's text by playing it on one of
	// the card's boards, which records while the panel is open
	// (move-recording.svelte.js). The line starts where its first move is
	// played: the board's line's end, or wherever on its own line the board
	// was stepped back to. Insert writes it as the text has it,
	// {4...Nd5 5.Nxd5}. A line already written is changed by editing its text.
	// `boards` is the card's boards in reading order, [{ id, number, fen, moves }],
	// read afresh as the card is edited; `fallback` the board the text at the
	// caret plays its lines on by default, which the panel opens on and which
	// the line then need not name. onInsert is handed the line's text.
	let { boards, fallback = null, onInsert, onClose } = $props();

	const fallbackBoard = () => boards.find(b => b.number === fallback) ?? boards[0];
	// the board the line is for, held by its id: one added or taken away
	// before it renumbers it, an edit to it changes where the moves play from
	// svelte-ignore state_referenced_locally -- the panel is built fresh each time it opens
	let boardId = $state(fallbackBoard()?.id ?? null);
	let chosen = $derived(boards.find(b => b.id === boardId) ?? null);
	let replay = $derived(chosen ? replayMoves(chosen) : { fens: [], moveInfos: [] });
	// the ply of the board's own line the moves leave it at, null for its end
	// until a first move is played somewhere else; and the moves played
	let from = $state(null);
	let moves = $state([]);
	let fromPly = $derived(Math.min(from ?? replay.moveInfos.length, replay.moveInfos.length));
	// as many of them as still play there: the board's line may have been
	// edited under them
	let playing = $derived.by(() => {
		const fen = replay.fens[fromPly];
		if (!fen || moves.length === 0) return [];
		const played = replayMoves({ fen, moves }).moveInfos.length;
		return played === moves.length ? moves : moves.slice(0, played);
	});
	let written = $derived(chosen && playing.length > 0 ? lineText({ board: chosen.number, fen: replay.fens[fromPly], moves: playing, fallback }) : "");

	let panel = $state();
	onMount(() => panel?.focus());

	// the board the moves are for records them: it stands where they have
	// got to and hands back each move played on it. Set only when they
	// differ: the board goes back to the last of them each time they are set.
	$effect(() => {
		moveRecording.boardId = chosen?.id ?? null;
		moveRecording.from = fromPly;
		const line = playing;
		if (untrack(() => moveRecording.moves.join(" ")) !== line.join(" ")) moveRecording.moves = [...line];
	});
	// its board taken away, the line starts again on the text's board
	$effect(() => {
		if (!chosen && boards.length > 0) untrack(() => chooseBoard(fallbackBoard().id));
	});
	// A move played on the board, at `at`: { from, ply } — after the first
	// `ply` moves of the line, put in place of the rest; or, played on the
	// board's own line (ply 0 there), the first move of a line starting there.
	const recordMove = (san, at) => {
		const kept = at.from === fromPly ? playing.slice(0, at.ply) : [];
		from = at.from;
		moves = [...kept, san];
		panel?.focus();
	}
	const takeBack = () => {
		moves = playing.slice(0, -1);
		panel?.focus();
	}
	// another board, chosen here or clicked, starts the line afresh on it
	const chooseBoard = id => {
		if (id === boardId) return;
		boardId = id;
		from = null;
		moves = [];
	}
	const pickBoard = id => {
		if (boards.some(b => b.id === id)) chooseBoard(id);
		panel?.focus();
	}
	moveRecording.waiting = false;
	moveRecording.onMove = recordMove;
	moveRecording.onPick = pickBoard;
	onDestroy(stopRecording);

	const insert = () => {
		if (written) onInsert(written);
	}

	// Enter inserts from anywhere in the panel but its buttons and the board
	// choice, which keep their own Enter
	const handleKeydown = e => {
		if (e.key === "Enter" && !["BUTTON", "SELECT"].includes(e.target.tagName)) {
			e.preventDefault();
			insert();
		} else if (e.key === "Escape") {
			e.preventDefault();
			onClose();
		}
	}
</script>

<!-- the panel takes the keyboard for Enter and Escape while the moves are
     played with the mouse -->
<div class="move-dialog" role="dialog" aria-label="Insert moves" tabindex="-1" bind:this={panel} onkeydown={handleKeydown}>
	{#if boards.length > 1}
		<label>
			Board
			<select value={boardId} onchange={e => chooseBoard(e.currentTarget.value)}>
				{#each boards as board}
					<option value={board.id}>{board.number}</option>
				{/each}
			</select>
		</label>
	{/if}
	<!-- the line as the text will have it, or what to do; always there, so
	     the panel does not jump -->
	<p class="line" class:empty={!written}>
		{#if moveRecording.waiting}
			Board {chosen?.number} is open in its editor: close it to play the moves on it
		{:else if written}
			{written}
		{:else}
			Play the moves on the board, from where the line starts
		{/if}
	</p>
	<div class="row">
		<button class="insert-btn" onclick={insert} disabled={!written}>Insert</button>
		<button class="take-back-btn" onclick={takeBack} disabled={moves.length === 0}>Take back</button>
		<button class="cancel-btn" onclick={onClose}>Cancel</button>
	</div>
</div>

<style>
	/* hangs under the menu bar, over the editor below it */
	.move-dialog {
		position: absolute;
		top: 100%;
		left: 0;
		z-index: 5;
		background: white;
		border: 1px solid rgba(0, 0, 0, 0.2);
		border-radius: 3px;
		box-shadow: rgba(0, 0, 0, 0.12) 0 4px 12px;
		padding: 10px 12px;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 8px;
		font-size: 0.9rem;
		outline: none;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	label {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}
	.line {
		margin: 0;
		min-width: 260px;
		min-height: 1.2em;
	}
	.line.empty {
		color: rgba(0, 0, 0, 0.55);
	}
	.insert-btn,
	.take-back-btn,
	.cancel-btn {
		padding: 3px 10px;
	}
</style>
