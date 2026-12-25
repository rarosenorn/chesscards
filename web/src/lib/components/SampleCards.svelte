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
	let turnable = $derived(open ? [] : cards.filter(card => card.card_type !== "article"));
	let allShown = $derived(turnable.every(card => shown.has(card.id)));
	const toggle = id => shown.has(id) ? shown.delete(id) : shown.add(id);
	const toggleAll = () => {
		if (allShown) shown.clear();
		else for (const card of turnable) shown.add(card.id);
	}
</script>

<div class="sample-cards">
	{#if turnable.length > 1}
		<button type="button" class="std-btn all" onclick={toggleAll}>{allShown ? "Hide all" : "Show all"}</button>
	{/if}
	{#each cards as card, i (card.id)}
		{@const turns = turnable.includes(card)}
		<section>
			<h3>{i + 1}/{cards.length} - Card type: {TYPES[card.card_type] ?? TYPES.basic}</h3>
			<FlashcardBrowse {card} fitted hidden={turns && !shown.has(card.id)} onReveal={() => shown.add(card.id)} />
			{#if turns}
				<button type="button" class="std-btn turn" onclick={() => toggle(card.id)}>{shown.has(card.id) ? "Hide" : "Show"}</button>
			{/if}
		</section>
	{/each}
</div>

<style>
	.sample-cards {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 40px;
		/* as wide as the line under the tabs */
		margin: 20px -5px 0 -5px;
		padding: 30px 30px 36px 30px;
		background-color: #efefef;
	}
	/* on the first card's line, over its right edge */
	.all {
		position: absolute;
		top: 14px;
		right: 30px;
	}
	section {
		display: flex;
		flex-direction: column;
	}
	.turn {
		align-self: center;
		min-width: 90px;
		margin-top: 12px;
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
