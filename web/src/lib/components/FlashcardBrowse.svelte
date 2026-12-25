<script>
	import { alignByWrap } from "$lib/text-block-wrap.js"
	import { boardAlignment } from "$lib/side-alignment.js"
	import { ttGenerateHTML } from "../tiptap-utility.js"
	import { countBoards, boardsBefore, sideHasContent, countPuzzles, blockKey } from "../card-utils.js"
	import Chessboard from "./Chessboard.svelte"
	import ArticleView from "./ArticleView.svelte"
	import { parseMoveRef, markMoveRefs, moveRefLines } from "$lib/tiptap-move-ref.js"
	import { withMoveLines, numberedBoards, defaultBoard, firstSteppableBoard } from "$lib/move-lines.js"

	// hidden: the card shown as study shows it before the reveal — the front
	// alone, its boards' back layers hidden and its puzzles to play; playing
	// the last of them calls onReveal, as it turns the card in study
	// fitted: only as tall as what is on it, for sample cards in a list; else
	// it keeps study's height. Hidden, it holds the room its back takes, so
	// the cards under it stay where they are when the back shows: up to the
	// height of a card in study before Show, which a longer back grows past
	// footer: what closes the card under its sides (Add cards' preview puts
	// study's buttons there)
	// active: whether its board takes the keyboard, one card in a list of them
	let { card, active = true, hidden = false, onReveal = null, fitted = false, footer = null } = $props();

	// A move written in the card's text drives the board it names (see
	// tiptap-move-ref.js): the click is handed to that board by number, and
	// the nonce makes a second click on the same move a second request. One
	// store for the whole card — a board on the front is as nameable from the
	// back's text as from its own side's.
	let asides = $state({});
	let clicks = 0;
	$effect(() => { void card; asides = {} });
	// ...and each board answers with where it now stands, so the move it is
	// showing is marked in the text that named it — an aside is nowhere else
	let boardAt = $state({});
	let cardElement = $state();
	// the card's boards as its lines name them
	let lineBoards = $derived(numberedBoards(card.front, card.back));
	$effect(() => { void card; void hidden; markMoveRefs(cardElement, boardAt) });
	const handleTextClick = e => {
		const token = e.target.closest?.("[data-move-ref]");
		if (!token) return;
		const ref = parseMoveRef(token);
		if (ref) asides[ref.board] = { ...ref, nonce: ++clicks };
	}

	// where the arrows land: the card's first board with moves to step, its
	// own or a line in the text shown
	let focusBoardNumber = $derived(firstSteppableBoard(card.front, card.back, !hidden));
	let frontBoardCount = $derived(countBoards(card.front));
	// board numbers are only shown when the card has several boards to reference
	let showBoardNumbers = $derived(frontBoardCount + countBoards(card.back) > 1);

	let frontPuzzles = $derived(countPuzzles(card.front));
	let solvedBoards = new Set();

	// a fitted card's parts, for the room its hidden back is held
	let frontHeight = $state(0);
	let backHeight = $state(0);
	let footerHeight = $state(0);
	$effect(() => { void card.id; if (hidden) solvedBoards = new Set(); });
	const boardSolved = n => {
		solvedBoards.add(n);
		if (hidden && solvedBoards.size >= frontPuzzles) onReveal?.();
	}
</script>

{#snippet side(side, otherSide, boardNumberOffset, authorView, onBack = false)}
<div
	class="card-side"
	data-board-align={boardAlignment(side, otherSide)}
>
	{#each side as block, blockIndex (blockKey(side, blockIndex))}
		{#if block.type === "text"}
			<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -- the moves inside are pointer targets; the board's own move line is the keyboard's way through a line -->
			<div class="text-block" onclick={handleTextClick} {@attach alignByWrap}>
				{@html ttGenerateHTML(withMoveLines(block.content, { boards: lineBoards, fallback: defaultBoard(boardNumberOffset + boardsBefore(side, blockIndex), lineBoards.length) }))}
			</div>
		{:else if block.type === "chessboards"}
			<div
				class={{
					"single-board-block": block.content.length < 2,
					"board-grid-block": block.content.length > 1
				}}
			>
				{#each block.content as chessboard, boardIndex}
					<!-- the board's number is what the text calls it by, whether
					     or not the card is showing numbers -->
					{@const n = boardNumberOffset + boardsBefore(side, blockIndex) + boardIndex + 1}
					<div class="board-container">
						<!-- low floor: two squeezed boards must shrink, not overflow
					     their cells and crush the gap between them -->
					<Chessboard
						board={chessboard}
						revealed={!hidden}
						holdsRoom={fitted}
						authorView={authorView && !hidden}
						{onBack}
						playable={!onBack && !hidden}
						onSolved={hidden ? () => boardSolved(n) : null}
						analysis
						minWidth="280px"
						number={showBoardNumbers ? n : null}
						autoFocus={active && n - 1 === focusBoardNumber}
						aside={asides[n]}
						onPosition={at => boardAt[n] = at}
						lines={() => moveRefLines(cardElement, n)}
					/>
					</div>
				{/each}
			</div>
		{/if}
	{/each}
</div>
{/snippet}

<!-- an article is a page, shown as study shows it, less its title -->
{#if card.card_type === "article"}
	<ArticleView blocks={card.front} {fitted} />
{:else}
<div
	class="flashcard card-surface"
	class:fitted
	class:text-only={frontBoardCount + countBoards(card.back) === 0}
	bind:this={cardElement}
>
	{#if fitted}
		<div class="part" bind:offsetHeight={frontHeight}>{@render side(card.front, card.back, 0, true)}</div>
		{#if sideHasContent(card.back)}
			<div
				class="back-room"
				class:held={hidden}
				inert={hidden}
				style:height={hidden ? `clamp(0px, var(--held-most) - ${frontHeight + footerHeight}px, ${backHeight}px)` : null}
			>
				<div class="part" bind:offsetHeight={backHeight}>
					<div class="side-gap"></div>
					{@render side(card.back, card.front, frontBoardCount, false, true)}
				</div>
			</div>
		{/if}
		<div class="part" bind:offsetHeight={footerHeight}>{@render footer?.()}</div>
	{:else}
	{@render side(card.front, card.back, 0, true)}
	<!-- the divider only when the back has VISIBLE content — a card whose
	     answer lives on the front boards' back layers gets no delimiter -->
	{#if !hidden}
		{#if sideHasContent(card.back)}
			<div class="side-gap"></div>
		{/if}
		{@render side(card.back, card.front, frontBoardCount, false, true)}
	{/if}
	{@render footer?.()}
	{/if}
</div>
{/if}

<style>
	/* board/text layout inside the card comes from app.css ("card board
	   layout"), shared with the study page */
	.flashcard {
		align-items: center;
		margin-top: 32px;
		margin-bottom: 40px;
		/* the same floor the study card keeps, so a card does not change
		   size between the two views */
		min-height: calc(var(--solo-board-size) + var(--card-stack) - var(--grade-row));
		/* the card's rim, wider than the divider's 12px between the
		   sides — same relation as on the study card */
		padding: 24px var(--card-side-padding);
	}
	/* each side in the middle of its half: the same air at the card's edges
	   as at the line between them */
	.flashcard.fitted {
		min-height: 0;
		padding-block: 24px;
	}
	.part,
	.back-room {
		align-self: stretch;
		display: flex;
		flex-direction: column;
	}
	/* most a hidden card is held to: study's card with a line of answer, less
	   the rims here, and the wider air around the line between the sides */
	.fitted {
		--held-most: calc(var(--solo-board-size) + var(--card-furniture) - 48px + 40px);
	}
	.back-room {
		flex: none;
	}
	.back-room.held {
		visibility: hidden;
		overflow: hidden;
	}
	.back-room > .part {
		flex: none;
	}
	.fitted .side-gap {
		margin-block: 24px;
	}
</style>
