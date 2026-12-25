<script>
	import FlashcardBrowse from "./FlashcardBrowse.svelte"

	// A marketplace deck's sample cards, each under its number and type and
	// with a clear edge, so where one ends and the next begins is seen on the
	// white page.
	let { cards } = $props();

	const TYPES = { basic: "Basic", tactic: "Tactic", article: "Article" };
</script>

<div class="sample-cards">
	{#each cards as card, i (card.id)}
		<section>
			<h3>Sample card {i + 1} - Card type: {TYPES[card.card_type] ?? TYPES.basic}</h3>
			<FlashcardBrowse {card} fitted />
		</section>
	{/each}
</div>

<style>
	.sample-cards {
		display: flex;
		flex-direction: column;
		gap: 32px;
		margin-top: 25px;
	}
	/* over the card's left edge, a little in */
	h3 {
		box-sizing: border-box;
		width: 100%;
		max-width: var(--flashcard-width);
		margin: 0 auto;
		padding: 0 0 5px 4px;
		font-size: 0.95rem;
		font-weight: 600;
		color: rgba(0, 0, 0, 0.8);
	}
	/* the gap spaces the cards here, not the margins of their own */
	section > :global(.card-surface.card-surface) {
		margin-top: 0;
		margin-bottom: 0;
		border: 1px solid #a9a9a9;
		box-shadow: none;
	}
</style>
