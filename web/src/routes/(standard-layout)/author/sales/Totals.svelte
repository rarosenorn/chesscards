<script>
	// how many sales and refunds the table holds, under it (its total row
	// adds up the amounts): refunds are those of the sales counted,
	// refundsMade the period's own, whichever sales they undo
	let { sales = 0, refunds = 0, refundsMade = 0 } = $props();
</script>

<p class="totals">
	<span>Total sales: {sales}{#if refunds > 0}{` (${refunds} refunded)`}{/if}</span>
	{#if refundsMade > 0}<span>Refunds: {refundsMade}</span>{/if}
</p>

<style>
	.totals {
		display: flex;
		justify-content: flex-end;
		gap: 24px;
		margin: 10px 0 0 0;
		color: rgba(0, 0, 0, 0.75);
		font-variant-numeric: tabular-nums;
	}
</style>
