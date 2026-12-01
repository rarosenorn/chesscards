<script>
	import { onMount, onDestroy } from "svelte"
	import { replayMoves, moveLabel } from "$lib/board-utils.js"
	import { parseAside, cleanMoveToken } from "$lib/tiptap-move-ref.js"
	import { lineText, ANNOTATIONS } from "$lib/move-lines.js"
	import { moveRecording, stopRecording } from "$lib/move-recording.svelte.js"

	// Writes a line of moves into the card's text, {4...Nd5 5.Nxd5}, as it is
	// typed (move-lines.js): pick the board, pick the position the moves
	// follow from, type them or play them on that board, which records while
	// the panel is open (move-recording.svelte.js).
	// `boards` is the card's boards in reading order, [{ id, number, fen, moves }];
	// `fallback` the board the text at the caret plays its lines on by default,
	// which the panel opens on and which the line then need not name;
	// `editing` the line written at the caret, { board, from, moves }, which
	// the panel opens on to rewrite. onInsert is handed the line's text.
	let { boards, fallback = null, editing = null, onInsert, onClose } = $props();

	// svelte-ignore state_referenced_locally -- the panel is built fresh each time it opens
	let boardNumber = $state(boards.some(b => b.number === (editing?.board ?? fallback)) ? editing?.board ?? fallback : boards[0]?.number ?? 1);
	let chosen = $derived(boards.find(b => b.number === boardNumber) ?? boards[0]);
	let replay = $derived(chosen ? replayMoves(chosen) : { fens: [], moveInfos: [] });
	// null follows the end of the line — where the board itself leaves off,
	// and what an aside is usually written against; a shorter line under a
	// board switch clamps rather than pointing past its own end
	// a line opened on starts where it does, unless its board's line no longer
	// reaches that far
	// svelte-ignore state_referenced_locally -- the panel is built fresh each time it opens
	let from = $state(editing && editing.from <= replay.moveInfos.length ? editing.from : null);
	let fromPly = $derived(Math.min(from ?? replay.moveInfos.length, replay.moveInfos.length));
	// svelte-ignore state_referenced_locally -- the panel is built fresh each time it opens
	let text = $state(editing?.moves ?? "");
	let parsed = $derived(parseAside(replay.fens[fromPly] ?? "", text));
	let ready = $derived(parsed.moves.length > 0 && !parsed.error);
	// each move's annotation as typed after it in the field ("Qh4?"), which
	// the line keeps after it
	let glyphs = $derived(text.trim().split(/\s+/).filter(token => cleanMoveToken(token)).map(token => {
		const mark = /[!?]+$/.exec(token)?.[0] ?? "";
		return ANNOTATIONS.includes(mark) ? mark : "";
	}));
	// the moves as they will read in the text, numbered from where they branch
	let preview = $derived(parsed.infos.map((info, i) => moveLabel(info, i) + (glyphs[i] ?? "")).join(" "));

	let input = $state();
	onMount(() => input?.focus());

	// the board the moves are for records them: it stands where they have
	// got to and hands back each move played on it
	$effect(() => {
		moveRecording.boardId = chosen?.id ?? null;
		moveRecording.from = fromPly;
		moveRecording.moves = parsed.moves;
		moveRecording.blocked = !!parsed.error;
	});
	// A move played after the first `ply` of them: added at the end, or, on
	// a board stepped back into them, put in place of the rest. The field
	// keeps its own writing (move numbers, a "!?") up to there.
	const recordMove = (san, ply) => {
		const tokens = text.trim().split(/\s+/).filter(Boolean);
		let cut = tokens.length;
		if (ply < parsed.moves.length) {
			let seen = 0;
			cut = tokens.findIndex(token => cleanMoveToken(token) && seen++ === ply);
			if (cut < 0) cut = tokens.length;
		}
		text = [...tokens.slice(0, cut), san].join(" ");
		input?.focus();
	}
	// a click on another of the card's boards makes it the one
	const pickBoard = id => {
		const picked = boards.find(b => b.id === id);
		if (picked) boardNumber = picked.number;
		input?.focus();
	}
	moveRecording.waiting = false;
	moveRecording.onMove = recordMove;
	moveRecording.onPick = pickBoard;
	onDestroy(stopRecording);

	const insert = () => {
		if (!ready) return;
		onInsert(lineText({ board: boardNumber, fen: replay.fens[fromPly], moves: parsed.moves, fallback, glyphs }));
	}

	const handleKeydown = e => {
		if (e.key === "Enter") {
			e.preventDefault();
			insert();
		} else if (e.key === "Escape") {
			e.preventDefault();
			onClose();
		}
	}
</script>

<!-- the panel hears Escape and Enter for the field inside it, which is where
     focus lands; it is not a focus stop itself -->
<div class="move-dialog" role="dialog" aria-label="Insert moves" tabindex="-1" onkeydown={handleKeydown}>
	<div class="row">
		{#if boards.length > 1}
			<label>
				Board
				<select bind:value={boardNumber}>
					{#each boards as board}
						<option value={board.number}>{board.number}</option>
					{/each}
				</select>
			</label>
		{/if}
		<label>
			After
			<select bind:value={from}>
				<option value={null}>the line's end</option>
				<option value={0}>the start position</option>
				{#each replay.moveInfos as info, i}
					<option value={i + 1}>{moveLabel(info, 0)}</option>
				{/each}
			</select>
		</label>
	</div>
	<div class="row">
		<!-- svelte-ignore a11y_autofocus -->
		<input
			bind:this={input}
			bind:value={text}
			type="text"
			placeholder="Nf6 Bd3 e6"
			spellcheck="false"
			aria-label="Moves"
		/>
		<button class="insert-btn" onclick={insert} disabled={!ready}>Insert</button>
		<button class="cancel-btn" onclick={onClose}>Cancel</button>
	</div>
	<!-- one line under the field, always there so the panel does not jump:
	     what the text will say, or the move that does not play from here -->
	<p class="note" class:error={!!parsed.error}>
		{#if parsed.error}
			{parsed.error} cannot be played from there
		{:else if moveRecording.waiting}
			Board {boardNumber} is open in its editor: close it to play the moves on it
		{:else if preview}
			{preview}
		{:else}
			Play the moves on the board, or type them
		{/if}
	</p>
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
		gap: 8px;
		font-size: 0.9rem;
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
	input {
		width: 260px;
		padding: 3px 6px;
		font-size: 0.9rem;
	}
	.insert-btn,
	.cancel-btn {
		padding: 3px 10px;
	}
	.note {
		margin: 0;
		min-height: 1.2em;
		color: rgba(0, 0, 0, 0.55);
	}
	.note.error {
		color: #c0392b;
	}
</style>
