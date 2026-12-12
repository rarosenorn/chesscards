<script>
	// One window of /altdesign: the card as study shows it, in a frame as
	// tall as the window being tried. The bar stands in for study's deck tab
	// bar; in zen it steps aside with the top bar, as study's does.
	import FlashcardBrowse from "$lib/components/FlashcardBrowse.svelte"
	import { sampleCards } from "$lib/design-sample-card.js"
	import { page } from "$app/state"
	import { onMount } from "svelte"
	import { zen, zenHidden } from "$lib/zen-state.svelte.js"

	let card = $derived((sampleCards.find(entry => entry.id === page.url.searchParams.get("card")) ?? sampleCards[0]).card);

	// zen for this frame alone: not setZen, which would keep it for study
	onMount(() => {
		zen.on = page.url.searchParams.get("zen") === "1";
		zen.studying = true;
		return () => { zen.studying = false };
	});

	// the card's width, told to the page holding the frame
	const reportWidth = card => {
		const observer = new ResizeObserver(() =>
			window.parent.postMessage({ cardWidth: Math.round(card.getBoundingClientRect().width) }, location.origin));
		observer.observe(card);
		return () => observer.disconnect();
	};
</script>

<div class="frame-page">
	<div class="deck-bar" class:zen-hidden={zenHidden()}></div>
	{#key card}
		<div class="card-holder" {@attach holder => reportWidth(holder.querySelector(".flashcard"))}>
			<FlashcardBrowse {card} />
		</div>
	{/key}
</div>

<style>
	:global(main:has(.frame-page)) {
		padding-bottom: var(--card-air);
	}
	.deck-bar {
		height: 38px;
		background-color: white;
		border-bottom: 1px solid rgba(0, 0, 0, 0.1);
	}
	.deck-bar.zen-hidden {
		display: none;
	}
	/* the study card's sizing (Study.svelte) */
	.frame-page :global(.flashcard) {
		box-sizing: border-box;
		margin-top: var(--card-air);
		margin-bottom: 0;
		padding: 24px var(--card-side-padding) 10px var(--card-side-padding);
		--board-height-budget: calc(var(--study-chrome, 110px) + var(--card-air) + var(--card-furniture));
		min-height: calc(100dvh - var(--study-chrome, 110px) - 2 * var(--card-air));
	}
</style>
