<script>
	import { SvelteSet } from "svelte/reactivity"
	import FlashcardBrowse from "./FlashcardBrowse.svelte"

	// A marketplace deck's sample cards, each under its number and type,
	// on a grey panel inside the white page: a card looks as it does in study,
	// and where one ends and the next begins is seen. As in study its back is
	// hidden until Show, or until its puzzle is solved; an article has no back.
	// open: every back there from the start, for an admin reading them all
	let { cards, open = false } = $props();

	const TYPES = { basic: "Basic", tactic: "Tactic", article: "Article" };

	let shown = new SvelteSet();
	const toggle = id => shown.has(id) ? shown.delete(id) : shown.add(id);
</script>

<div class="sample-cards">
	{#each cards as card, i (card.id)}
		{@const turns = !open && card.card_type !== "article"}
		<section>
			<h3>{i + 1}/{cards.length} - Card type: {TYPES[card.card_type] ?? TYPES.basic}</h3>
			{#snippet turn()}
				<button type="button" class="std-btn turn" onclick={() => toggle(card.id)}>{shown.has(card.id) ? "Hide" : "Show"}</button>
			{/snippet}
			<FlashcardBrowse {card} fitted hidden={turns && !shown.has(card.id)} onReveal={() => shown.add(card.id)} footer={turns ? turn : null} />
		</section>
	{/each}
</div>

<style>
	.sample-cards {
		display: flex;
		flex-direction: column;
		gap: 32px;
		/* as wide as the line under the tabs */
		margin: 20px -5px 0 -5px;
		padding: 26px 30px 36px 30px;
		background-color: #efefef;
	}
	.turn {
		align-self: center;
		min-width: 90px;
		margin-top: 24px;
	}
	/* over the card's left edge, a little in */
	h3 {
		box-sizing: border-box;
		width: 100%;
		max-width: var(--flashcard-width);
		margin: 0 auto;
		padding: 0 0 5px 4px;
		font-size: 0.875rem;
		font-weight: 500;
		color: rgba(0, 0, 0, 0.65);
	}
	/* the gap spaces the cards here, not the margins of their own */
	section > :global(.card-surface.card-surface) {
		margin-top: 0;
		margin-bottom: 0;
	}
</style>
