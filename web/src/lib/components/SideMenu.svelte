<script>
	// The list of a page's parts at the left of its card (the wiki's
	// sections, the marketplace's categories), as an old wiki's sidebar: a
	// framed box under a small grey title, the entries as links after square
	// bullets, the one shown in bold black.
	// items: { href, label, current }.
	let { title, items } = $props();
</script>

<nav class="side-menu" aria-label={title}>
	<div class="title">{title}</div>
	<ul>
		{#each items as item (item.href)}
			<li class:current={item.current}>
				<a href={item.href} aria-current={item.current ? "page" : undefined}>{item.label}</a>
			</li>
		{/each}
	</ul>
</nav>

<style>
	/* one width on every page, with room for a level under an entry */
	.side-menu {
		width: 240px;
		border: 1px solid #c8c8c8;
		background-color: #fafafa;
	}
	.title {
		padding: 4px 10px;
		font-size: 0.78rem;
		text-transform: lowercase;
		letter-spacing: 0.02em;
		color: #444;
		background-color: #e4e4e4;
		border-bottom: 1px solid #c8c8c8;
	}
	ul {
		margin: 0;
		padding: 8px 10px 10px 26px;
		list-style: square;
		color: #999;
	}
	li {
		padding: 3px 0;
		font-size: 0.92rem;
	}
	a {
		color: var(--accent);
		text-decoration: none;
	}
	a:hover {
		text-decoration: underline;
	}
	li.current a {
		color: #111;
		font-weight: 700;
	}
</style>
