<script>
	// The list of a page's parts at the left of its card (the wiki's
	// sections, the marketplace's categories): a framed box under a small grey
	// title, each entry with an edge of its own color; the one shown, and the
	// one under the pointer, take a tint of it.
	// items: { href, label, color, current }, color one of the color-* names
	// in the styles below.
	let { title, items } = $props();
</script>

<nav class="side-menu" aria-label={title}>
	<div class="title">{title}</div>
	<div class="rows">
		{#each items as item (item.href)}
			<a
				href={item.href}
				class="color-{item.color ?? 'grey'}"
				class:current={item.current}
				aria-current={item.current ? "page" : undefined}
			>{item.label}</a>
		{/each}
	</div>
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
	.rows {
		padding: 8px;
	}
	a {
		display: block;
		padding: 7px 10px 7px 14px;
		font-size: 0.95rem;
		color: #333;
		text-decoration: none;
		background-color: white;
		box-shadow: inset 5px 0 0 var(--edge);
		border-top: 1px dashed #c4c4c4;
	}
	a:first-child {
		border-top: none;
	}
	a:hover {
		background-color: var(--tint);
	}
	a.current {
		background-color: var(--tint);
		color: var(--ink);
		font-weight: 700;
	}
	/* each color: the edge, the tint of the row shown, and its words' ink */
	.color-grey { --edge: #9a9a9a; --tint: #f1f1f1; --ink: #555; }
	.color-blue { --edge: #4682b4; --tint: #e6f2fd; --ink: #2f5f86; }
	.color-yellow { --edge: #c9b440; --tint: #fdfbd8; --ink: #76682a; }
	.color-teal { --edge: #4fae86; --tint: #dcf8ea; --ink: #2c6b52; }
	.color-purple { --edge: #a571a8; --tint: #f4e6f4; --ink: #6e4470; }
	.color-green { --edge: #6fae5a; --tint: #e7f8e3; --ink: #436b35; }
	.color-orange { --edge: #d08b4a; --tint: #fdeedd; --ink: #84562a; }
</style>
