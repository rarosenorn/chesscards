<script>
	let { page, pageCount, onpage, element = $bindable() } = $props();

	// the first and last pages and one each side of this one, always seven
	// places, so the row keeps its width from page to page
	let pageList = $derived.by(() => {
		const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
		if (pageCount <= 7) return range(1, pageCount);
		const from = Math.max(Math.min(page - 1, pageCount - 4), 3);
		const to = Math.min(Math.max(page + 1, 5), pageCount - 2);
		return [1, from > 3 ? "gap" : 2, ...range(from, to), to < pageCount - 2 ? "gap" : pageCount - 1, pageCount];
	});
</script>

{#if pageCount > 1}
	<nav class="pager" aria-label="Pages" bind:this={element}>
		<button type="button" disabled={page === 1} onclick={() => onpage(page - 1)}>Previous</button>
		{#each pageList as n, i (n === "gap" ? `gap-${i}` : n)}
			{#if n === "gap"}
				<span class="slot gap">…</span>
			{:else}
				<button type="button" class="slot" aria-current={n === page ? "page" : undefined} onclick={() => onpage(n)}>{n}</button>
			{/if}
		{/each}
		<button type="button" disabled={page === pageCount} onclick={() => onpage(page + 1)}>Next</button>
	</nav>
{/if}

<style>
	.pager {
		display: flex;
		justify-content: center;
		gap: 4px;
		margin: 6px 0 0 0;
		font-size: 0.875rem;
		font-variant-numeric: tabular-nums;
	}
	.pager > :first-child {
		margin-right: 4px;
	}
	.pager > :last-child {
		margin-left: 4px;
	}
	.slot {
		min-width: 2ch;
		text-align: center;
	}
	button {
		padding: 0;
		border: none;
		background: none;
		font: inherit;
		color: black;
		text-decoration: underline;
		cursor: pointer;
	}
	button:hover {
		text-decoration-thickness: 2px;
	}
	[aria-current="page"] {
		font-weight: 600;
		text-decoration: none;
		cursor: default;
	}
	button:disabled {
		color: rgba(0, 0, 0, 0.35);
		text-decoration: none;
		cursor: default;
	}
	.gap {
		color: rgba(0, 0, 0, 0.55);
	}
</style>
