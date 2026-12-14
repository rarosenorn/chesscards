<script>
	import { formatCents } from "$lib/money.js"

	// the author's sales and earnings over all their decks, over the Decks and
	// Sales tabs' tables
	let { decks } = $props();

	let sales = $derived(decks.reduce((sum, deck) => sum + deck.sales, 0));
	let refunds = $derived(decks.reduce((sum, deck) => sum + deck.refunds, 0));
	let earnedCents = $derived(decks.reduce((sum, deck) => sum + deck.earnedCents, 0));
</script>

{#if decks.length > 0}
	<p class="totals">
		<span>Total sales: <strong>{sales}</strong>{#if refunds > 0}{` (${refunds} refunded)`}{/if}</span>
		<span>Total earned: <strong>{formatCents(earnedCents)}</strong></span>
	</p>
{/if}

<style>
	.totals {
		display: flex;
		gap: 24px;
		margin: 0 0 14px 0;
		color: rgba(0, 0, 0, 0.75);
		font-variant-numeric: tabular-nums;
	}
	strong {
		font-weight: 600;
		color: black;
	}
</style>
