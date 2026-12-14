<script>
	// a table's totals, under it: paid decks' or a month's sales and
	// earnings, or free decks' downloads
	let { sales = 0, refunds = 0, earned = "", downloads = null } = $props();
</script>

<p class="totals">
	{#if downloads != null}
		<span>Total downloads: <strong>{downloads}</strong></span>
	{:else}
		<span>Total sales: <strong>{sales}</strong>{#if refunds > 0}{` (${refunds} refunded)`}{/if}</span>
		<span>Your share: <strong class="earned">{earned}</strong></span>
	{/if}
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
	strong {
		font-weight: 600;
		color: black;
	}
	/* the author's money: the one green, as the reviews' thumbs */
	.earned {
		color: #5a8a2a;
	}
</style>
