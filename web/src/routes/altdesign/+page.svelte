<script>
	// /design's padding drafts outside the standard page frame: one card on
	// the app's grey, where and how large study puts it, with the bar that
	// switches drafts standing in for study's deck tab bar.
	import FlashcardBrowse from "$lib/components/FlashcardBrowse.svelte"
	import { sampleCard, loneBoardCard } from "$lib/design-sample-card.js"
	import { onMount } from "svelte"
	import { zen, zenHidden, resetZen, setZen, peekAt } from "$lib/zen-state.svelte.js"

	const RIMS = [37, 52, 64, 80, 96];
	const cards = [
		{ name: "Two boards", card: sampleCard },
		{ name: "One board", card: loneBoardCard }
	];
	let rim = $state(37);
	let shown = $state(cards[0]);

	// zen as study has it: z toggles, Escape leaves, the top edge peeks, and
	// the switch bar steps aside with the top bar as the deck bar does
	onMount(() => {
		resetZen(null);
		zen.studying = true;
		return () => { zen.studying = false; zen.peeking = false };
	});
	const handleKeyDown = e => {
		if (e.ctrlKey || e.metaKey || e.altKey) return;
		if (e.key === "z") { e.preventDefault(); setZen(!zen.on); }
		else if (e.key === "Escape" && zen.on) { e.preventDefault(); setZen(false); }
	}
</script>

<svelte:window onkeydown={handleKeyDown} onmousemove={e => peekAt(e.clientY)} />

<div class="alt-page" style="--card-rim: {rim}px; --flashcard-width: {846 + 2 * rim}px">
	<div class="switch-bar" class:zen-hidden={zenHidden()}>
		{#each RIMS as r (r)}
			<button class:current={rim === r} onclick={() => rim = r}>{r}px{r === 37 ? " (now)" : ""}</button>
		{/each}
		<span class="width">card {846 + 2 * rim}px</span>
		<span class="spacer"></span>
		{#each cards as c (c.name)}
			<button class:current={shown === c} onclick={() => shown = c}>{c.name}</button>
		{/each}
	</div>
	{#key shown}
		<FlashcardBrowse card={shown.card} />
	{/key}
</div>

<style>
	:global(main:has(.alt-page)) {
		padding-bottom: var(--card-air);
	}
	/* the height of study's deck tab bar, so the card below starts where
	   study's does */
	.switch-bar {
		height: 38px;
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 0 16px;
		background-color: white;
		border-bottom: 1px solid rgba(0, 0, 0, 0.1);
		font-size: 0.85rem;
	}
	.switch-bar.zen-hidden {
		display: none;
	}
	.switch-bar button {
		padding: 3px 10px;
		border: 1px solid #ddd;
		border-radius: 4px;
		background-color: white;
		cursor: pointer;
	}
	.switch-bar button.current {
		color: var(--accent-text);
		background-color: var(--accent);
		border-color: var(--accent);
	}
	.width {
		margin-left: 8px;
		color: rgba(0, 0, 0, 0.55);
	}
	.spacer {
		flex-grow: 1;
	}
	/* the study card's sizing (Study.svelte), with the rim under trial */
	.alt-page :global(.flashcard) {
		box-sizing: border-box;
		margin-top: var(--card-air);
		margin-bottom: 0;
		padding: 24px var(--card-rim) 10px var(--card-rim);
		--board-height-budget: calc(var(--study-chrome, 110px) + var(--card-air) + var(--card-furniture));
		min-height: calc(100dvh - var(--study-chrome, 110px) - 2 * var(--card-air));
		--solo-board-size: min(
			((var(--flashcard-width) - 2 * var(--card-rim)) / 2 - var(--board-col-gap) / 2) * var(--board-solo-scale),
			100dvh - var(--board-height-budget)
		);
	}
</style>
