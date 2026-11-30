<script>
	import { tick } from "svelte"
	import Chessboard from "$lib/components/Chessboard.svelte"
	import Snowflake from "$lib/icons/Snowflake.svelte"
	import ChessboardEditor from "$lib/components/ChessboardEditor.svelte"
	import EyeIcon from "$lib/icons/Eye.svelte"
	import EyeOffIcon from "$lib/icons/EyeOff.svelte"
	import { isValidFen } from "$lib/isValidFen.js"
	import { boardFromPgn } from "$lib/pgn.js"
	import { moveRecording } from "$lib/move-recording.svelte.js"
	import { editorAsides } from "$lib/editor-asides.svelte.js"

	// The Svelte face of a chessboard PM node (mounted by tiptap-chessboard's
	// node view). board comes from the node's attrs; every change goes back out
	// through onUpdate as a whole-object replacement, which dispatches an attr
	// transaction — so undo covers board edits. An open board editor syncs its
	// working state out the same way but outside history (the document — and
	// everything derived from it, like the duplicate check — follows each edit
	// live); Cancel restores the opening snapshot, Save re-records the whole
	// edit as one undo step.
	// ui: shared { editingIds, editorStates, applyEditors } living outside the
	// node views, so an open editor survives the view being destroyed and
	// recreated (PM does that on drags) and the page can apply open editors on
	// submit.
	let { board, isBack, ui, onUpdate, onEditingChange, onCaretAfter, onDuplicate = null, boardMinWidth = "380px", caretParked = false } = $props();

	// svelte-ignore state_referenced_locally -- seeding local state from the shared set on mount is the point
	let isEditing = $state(ui.editingIds.has(board.id));
	// a board born with its editor open (insert) never passes openEditor: its
	// Cancel snapshot is the freshly inserted board itself. ??= so a node view
	// recreated mid-edit (drags) keeps the true opening state instead
	// svelte-ignore state_referenced_locally -- the mount-time board is the snapshot wanted
	if (isEditing) (ui.savedBoards ??= {})[board.id] ??= $state.snapshot(board);
	// The initial report is deferred one microtask (still pre-paint): it runs
	// during render, where a parent mutating its state would throw. Open/close
	// report synchronously — the wrapper's full-row class must change in the
	// same frame as the editor/board swap or the new content lays out in the
	// old width for a beat (the v1 jank).
	queueMicrotask(() => onEditingChange(isEditing));

	let editorRef = $state();
	let editBtn = $state();

	const openEditor = () => {
		// the state to return to on Cancel — kept in the shared ui so it
		// survives the node view being destroyed and recreated mid-edit
		(ui.savedBoards ??= {})[board.id] = $state.snapshot(board);
		ui.editingIds.add(board.id);
		onEditingChange(true);
		isEditing = true;
		// the document keeps focus with the caret parked (hidden) at the
		// board's right, so typing, Enter and arrows keep working exactly
		// like outside an editor; hosts without a virtual caret (v1) have
		// nothing to park
		if (onCaretAfter) onCaretAfter();
	}

	// closing unmounts the button that was focused, which would drop focus to
	// <body>; like v1, the board's Edit button takes the editor's place —
	// unless the host asked for the caret instead (onCaretAfter)
	const closeEditor = async () => {
		openInMoves = false;
		ui.openInMovesIds?.delete(board.id);
		ui.editingIds.delete(board.id);
		delete ui.editorStates[board.id];
		delete ui.savedBoards?.[board.id];
		onEditingChange(false);
		isEditing = false;
		await tick();
		if (onCaretAfter) onCaretAfter();
		else editBtn?.focus({ preventScroll: true });
	}

	// The "Insert moves" panel records on this board: the board takes the
	// moves while its face is showing, says when its editor is open instead,
	// and is brought into view when the panel picks it off screen.
	let recordingHere = $derived(moveRecording.boardId === board.id);
	let boardArea = $state();
	$effect(() => {
		if (recordingHere) moveRecording.waiting = isEditing;
	});
	$effect(() => {
		if (!recordingHere || !boardArea) return;
		const { top, bottom } = boardArea.getBoundingClientRect();
		if (top < 0 || bottom > window.innerHeight) boardArea.scrollIntoView?.({ block: "center", behavior: "smooth" });
	});

	// on submit the page applies open editors as if Ok was pressed, without
	// closing them (same contract as CardSideEditor.applyOpenEditors)
	$effect(() => {
		if (!isEditing) return;
		ui.applyEditors[board.id] = () => {
			const data = editorRef?.getBoardData();
			if (data) onUpdate({ ...data, id: board.id });
		}
		return () => delete ui.applyEditors[board.id];
	});

	// Inline FEN, committed on change (blur/Enter) rather than per keystroke
	// so undo history holds one step per edit. v1's contract: a valid FEN
	// commits and drops the recorded line (the moves no longer apply);
	// invalid text persists on the board as fenInput — shown red, carried
	// into the editor, and caught by the page's submit gating.
	let fenDraft = $state(null);
	const shownFen = $derived(fenDraft ?? board.fenInput ?? board.fen);
	const fenInvalid = $derived((fenDraft ?? board.fenInput) != null && !isValidFen(fenDraft ?? board.fenInput));

	const commitFen = (value, moves = []) => {
		const next = { ...board };
		if (board.moves.length > 0) {
			next.moves = [];
			next.annotations = board.annotations[0] ? { 0: board.annotations[0] } : {};
			next.solutionAnnotations = board.solutionAnnotations?.[0] ? { 0: board.solutionAnnotations[0] } : {};
			next.solutionFrom = null;
			next.openAt = null;
		}
		if (isValidFen(value)) {
			next.fen = value;
			next.moves = moves;
			next.fenInput = undefined;
		} else {
			next.fenInput = value;
		}
		fenDraft = null;
		onUpdate(next);
	}

	// A pasted FEN is a position from elsewhere: it lands on the board at once
	// rather than waiting for blur, and the editor then opens on the moves
	// stage — there is nothing left to set up. Typing the same characters keeps
	// the commit-on-change contract, so the flag comes from the paste event.
	let fenPasted = false;
	// a board pasted into the text as a FEN arrives the same way (BoardPaste)
	// svelte-ignore state_referenced_locally -- the mount-time flag is the one wanted
	let openInMoves = $state(ui.openInMovesIds?.has(board.id) ?? false);
	// A pasted PGN is read off the clipboard, before the one-line field
	// drops its line breaks and glues moves together
	const handleFenPaste = e => {
		const game = boardFromPgn(e.clipboardData?.getData("text/plain") ?? "");
		if (!game) {
			fenPasted = true;
			return;
		}
		e.preventDefault();
		fenDraft = null;
		openInMoves = true;
		commitFen(game.fen, game.moves);
	}
	const handleFenInput = e => {
		fenDraft = e.target.value;
		if (!fenPasted) return;
		fenPasted = false;
		openInMoves = isValidFen(e.target.value);
		commitFen(e.target.value);
	}

	// v1's eye: the collapsed front board previews the turned card by
	// default; toggling off shows the student's pre-turn view
	let showBack = $state(true);

	// Add cards freezes single boards as well as whole sides: the flake shows
	// and toggles this board's flag. Only that page passes the two through
	// boardUi, so everywhere else the button is simply absent.
	const canFreeze = $derived(!!ui.toggleFrozenBoard);
	const frozen = $derived(!!ui.frozenBoards?.[board.id]);

	// v1: t toggles an open board editor's front/back recording layer, and
	// 1 / 2 switch its two stages, when the keyboard is in the board (never
	// while typing). Two ways it can be:
	// focus sits inside the board's own DOM (v1 focuses the board on open, and
	// a click on it does the same), or — in the block editor, which keeps the
	// document focused with its caret parked beside the board it just opened
	// — caretParked says the keyboard belongs to this board.
	//
	// Capture phase on window: with the caret parked, the block editor's own
	// keydown plugin would otherwise type the t into the document first.
	//
	// Ctrl+Enter follows the same rule: with the keyboard in the board it
	// saves this editor, and never reaches the host's submit-the-card. Fields
	// inside the board count here — saving is what finishes typing in them.
	const handleEditorShortcut = e => {
		if (!isEditing) return;
		const cell = e.target.closest?.(`[data-board-id="${board.id}"]`);
		if (!cell && !caretParked) return;
		if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key === "Enter") {
			e.preventDefault();
			e.stopPropagation();
			editorRef?.save();
			return;
		}
		if (e.ctrlKey || e.metaKey || e.altKey) return;
		const key = e.key.toLowerCase();
		if (key !== "t" && key !== "1" && key !== "2") return;
		// only fields inside the board count as typing: the block editor's
		// island sits within the document's contenteditable, which a bare
		// closest() matched from anywhere in the editor
		const field = e.target.closest?.("input, textarea, [contenteditable='true']");
		if (field && cell?.contains(field)) return;
		if (key === "t") editorRef?.toggleAnswer();
		else editorRef?.showStage(key === "1" ? "setup" : "moves");
		e.preventDefault();
		e.stopPropagation();
	}

	$effect(() => {
		window.addEventListener("keydown", handleEditorShortcut, true);
		return () => window.removeEventListener("keydown", handleEditorShortcut, true);
	});
</script>

{#if isEditing}
	<ChessboardEditor
		bind:this={editorRef}
		board={{ ...board, fenInput: fenDraft ?? board.fenInput ?? undefined }}
		boardOnBack={isBack}
		startInMoves={openInMoves}
		{frozen}
		onToggleFrozen={canFreeze ? () => ui.toggleFrozenBoard(board.id) : null}
		onFenValidityChange={valid => {
			if (!ui.invalidBoards) return;
			if (valid) delete ui.invalidBoards[board.id];
			else ui.invalidBoards[board.id] = true;
		}}
		restore={ui.editorStates[board.id]}
		persistState={state => {
			if (ui.editingIds.has(board.id)) ui.editorStates[board.id] = state;
		}}
		onLiveChange={data => onUpdate({ ...data, id: board.id }, { history: false })}
		onSave={data => {
			fenDraft = null;
			// the live syncs kept the document current but out of history; put
			// the opening state back first, so this one recorded step spans the
			// whole edit and a single undo reverts it
			const saved = ui.savedBoards?.[board.id];
			if (saved) onUpdate(saved, { history: false });
			onUpdate({ ...data, id: board.id });
			closeEditor();
		}}
		onCancel={() => {
			fenDraft = null;
			const saved = ui.savedBoards?.[board.id];
			if (saved) onUpdate(saved, { history: false });
			closeEditor();
		}}
	/>
{:else}
	<div class="board-area" bind:this={boardArea}>
		<Chessboard
			{board}
			recording={recordingHere ? moveRecording : null}
			aside={editorAsides.request?.id === board.id ? editorAsides.request : null}
			onPosition={at => editorAsides.at[board.id] = at}
			minWidth={boardMinWidth}
			flushBottom
			inEditor
			analysis
			authorView={!isBack}
			revealed={isBack ? true : showBack}
			onSolutionFromChange={value => onUpdate({ ...board, solutionFrom: value })}
		>
			<div class="button-row">
				<input
					class:invalid-fen={fenInvalid}
					value={shownFen}
					oninput={handleFenInput}
					onpaste={handleFenPaste}
					onchange={e => commitFen(e.target.value)}
					onkeydown={e => { if (e.key === "Enter") e.target.blur() }}
				/>
				{#if !isBack}
				<button
					class="show-back-btn"
					aria-pressed={showBack}
					onclick={() => showBack = !showBack}
				>
					{#if showBack}<EyeIcon />{:else}<EyeOffIcon />{/if}
					<span>Back</span>
				</button>
			{/if}
			{#if onDuplicate}
				<button onclick={onDuplicate}>Duplicate</button>
			{/if}
			<button class="edit-btn" bind:this={editBtn} onclick={openEditor}>Edit</button>
			{#if canFreeze}
				<button
					class="freeze-btn"
					class:frozen
					aria-pressed={frozen}
					aria-label={frozen ? "Unfreeze this board — it will clear with its side" : "Freeze this board — it will stay for the next card"}
					onclick={() => ui.toggleFrozenBoard(board.id)}
				>
					<Snowflake />
				</button>
			{/if}
			</div>
		</Chessboard>
	</div>
{/if}

<style>
	.board-area {
		position: relative;
		display: flex;
		flex-direction: column;
	}
	.button-row {
		/* overlap onto the board's bottom edge, covering the fractional-zoom
		   hairline seam (same as CardSideEditor) */
		margin: -1px 0 0 0;
		position: relative;
	}
	.button-row > * {
		border-radius: 0;
	}
	.button-row > input {
		flex: 1 1 auto;
		min-width: 0;
	}
	/* the FEN field is a text input, not a button: the row's shared button
	   mechanics (hover lift, press dip) don't apply to it */
	.button-row > input:hover,
	.button-row > input:active {
		border: 1px solid lightgrey;
		border-bottom: 1px solid darkgrey;
		background-color: #f5f5f5;
		box-shadow: none;
		transform: none;
	}
	.button-row > input:focus {
		position: relative;
		z-index: 1;
	}
	.button-row > input.invalid-fen {
		border: 1px solid #c00;
		outline-color: #c00;
	}
	.button-row > button {
		padding: 3px 16px;
	}
	/* bordered boards overlap deeper so no zoom factor can expose a seam */
	:global(.board-cell:has(.board.black-border)) .button-row,
	:global(.board-node:has(.board.black-border)) .button-row {
		margin-top: -2px;
	}
	/* front rows (with the eye): the FEN gets half the bar, the buttons
	   fill the rest at natural widths (v1) */
	.button-row:has(> .show-back-btn) > input {
		flex: 0 1 45%;
		box-sizing: border-box;
	}
	.button-row:has(> .show-back-btn) > button {
		flex: 1 1 auto;
		min-width: max-content;
		box-sizing: border-box;
		padding: 3px 12px;
		white-space: nowrap;
	}
	/* the freeze flake is an icon in a row of worded buttons: no wider than
	   the flake needs, a near black until it is holding something (greyscale
	   + a low brightness darkens it without flattening its shape) */
	.button-row .freeze-btn {
		flex: 0 0 auto;
		width: 30px;
		min-width: 30px;
		padding: 3px 0;
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 1.05rem;
		line-height: 0;
	}
	.freeze-btn :global(svg) {
		filter: grayscale(1) brightness(0.3);
		transition: filter 110ms ease;
	}
	.freeze-btn.frozen :global(svg) {
		filter: none;
	}
	/* fixed width so the eye toggles without shifting the row (v1) */
	.button-row .show-back-btn {
		width: 76px;
		padding: 3px 0;
		display: flex;
		gap: 5px;
		align-items: center;
		justify-content: center;
		white-space: nowrap;
	}
</style>
