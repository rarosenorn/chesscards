<script>
	import FlashcardBrowse from "./FlashcardBrowse.svelte"

	// A marketplace deck's sample cards, on the page's grey so each card stands
	// out from the next. It fills the foot of a StandardLayout page out to its
	// edges; boxed: set among other things instead.
	let { cards, boxed = false } = $props();
</script>

<div class="sample-cards" class:boxed>
	{#each cards as card (card.id)}
		<FlashcardBrowse {card} fitted />
	{/each}
</div>

<style>
	.sample-cards {
		display: flex;
		flex-direction: column;
		gap: 25px;
		margin: 0 -25px -25px -25px;
		padding: 25px;
		background-color: #efefef;
	}
	.sample-cards.boxed {
		margin: 0;
		border-radius: 4px;
	}
	/* the gap spaces the cards here, not the margins of their own */
	.sample-cards > :global(.card-surface.card-surface) {
		margin-top: 0;
		margin-bottom: 0;
	}
</style>
