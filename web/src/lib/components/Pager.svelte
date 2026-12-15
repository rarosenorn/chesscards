<script>
	let { page, pageCount, onpage, element = $bindable() } = $props();

	// four page numbers: four in a row around this one, the first and last
	// of them giving way to the first and last pages when those are further
	let pageList = $derived.by(() => {
		const shown = Math.min(4, pageCount);
		const first = Math.min(Math.max(page - Math.floor(shown / 2), 1), pageCount - shown + 1);
		const pages = Array.from({ length: shown }, (_, i) => first + i);
		const toFirst = first > 1 && page > 2;
		const toLast = pages[shown - 1] < pageCount && page < pageCount - 1;
		return [
			...(toFirst ? [1, "gap"] : []),
			...pages.slice(toFirst ? 1 : 0, toLast ? -1 : undefined),
			...(toLast ? ["gap", pageCount] : [])
		];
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
	.gap {
		color: rgba(0, 0, 0, 0.55);
	}
	button:disabled {
		color: rgba(0, 0, 0, 0.35);
		text-decoration: none;
		cursor: default;
	}
</style>
