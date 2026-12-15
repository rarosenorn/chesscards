<script>
	// a month's totals, under its table: refunds are those of the sales
	// counted, refundsMade the month's own, whichever sales they undo
	let { sales = 0, refunds = 0, refundsMade = 0, earned = "" } = $props();
</script>

<p class="totals">
	<span>Total sales: {sales}{#if refunds > 0}{` (${refunds} refunded)`}{/if}</span>
	{#if refundsMade > 0}<span>Refunds: {refundsMade}</span>{/if}
	<span>Author share: <span class="earned">{earned}</span></span>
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
	/* the author's money: the one green, as the reviews' thumbs */
	.earned {
		color: #5a8a2a;
	}
</style>
