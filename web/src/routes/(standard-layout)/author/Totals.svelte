<script>
	import { isFree, formatCents } from "$lib/money.js"

	// over the author's paid decks their sales and earnings, over the free
	// ones their downloads: under the Decks tab's two tables and the Sales tab's
	let { decks, paid } = $props();

	let shown = $derived(decks.filter(deck => isFree(deck.price) !== paid));
	const sum = key => shown.reduce((total, deck) => total + deck[key], 0);
</script>

<p class="totals">
	{#if paid}
		<span>Total sales: <strong>{sum("sales")}</strong>{#if sum("refunds") > 0}{` (${sum("refunds")} refunded)`}{/if}</span>
		<span>Total earned: <strong>{formatCents(sum("earnedCents"))}</strong></span>
	{:else}
		<span>Total downloads: <strong>{sum("sales")}</strong></span>
	{/if}
</p>

<style>
	.totals {
		display: flex;
		gap: 24px;
		margin: 10px 0 0 0;
		color: rgba(0, 0, 0, 0.75);
		font-variant-numeric: tabular-nums;
	}
	strong {
		font-weight: 600;
		color: black;
	}
</style>
