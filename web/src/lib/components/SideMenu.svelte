<script>
	// The list of a page's parts at the left of its card (the wiki's
	// sections, the marketplace's categories), as an old shop's Browse box:
	// a flat grey title strip, the entries under it each after a », dotted lines
	// between them, the one shown in bold with an accent bar.
	// items: { href, label, current }.
	let { title, items } = $props();
</script>

<nav class="side-menu" aria-label={title}>
	<div class="title">{title}</div>
	{#each items as item (item.href)}
		<a href={item.href} class:current={item.current} aria-current={item.current ? "page" : undefined}>{item.label}</a>
	{/each}
</nav>

<style>
	/* one width on every page, with room for a level under an entry */
	.side-menu {
		width: 240px;
		background-color: white;
		border: 1px solid #c8c8c8;
	}
	/* a flat grey strip, its word small and lowercase */
	.title {
		padding: 4px 10px;
		background-color: #e4e4e4;
		border-bottom: 1px solid #c8c8c8;
		font-size: 0.8rem;
		text-transform: lowercase;
		letter-spacing: 0.02em;
		color: #444;
	}
	a {
		display: block;
		padding: 6px 10px;
		border-top: 1px dotted #c8c8c8;
		font-size: 0.9rem;
		color: #333;
		text-decoration: none;
	}
	.title + a {
		border-top: none;
	}
	a::before {
		content: "\00BB\00A0";
		color: #999;
	}
	a:hover {
		color: var(--accent);
		text-decoration: underline;
	}
	a.current {
		font-weight: 700;
		color: #111;
		background-color: var(--accent-subtle);
		box-shadow: inset 3px 0 0 var(--accent);
	}
	a.current::before {
		color: var(--accent);
	}
</style>
