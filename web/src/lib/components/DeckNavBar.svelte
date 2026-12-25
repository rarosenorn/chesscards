<script>
	import { page } from "$app/state"
	import { goto } from "$app/navigation"
	import { zen, zenHidden, holdBars } from "$lib/zen-state.svelte.js"
	import { modalState } from "$lib/modals.svelte.js"
	import ScrollArea from "$lib/components/ScrollArea.svelte";
	import { SvelteSet } from "svelte/reactivity"

	// The bar under the site's, on the pages of a deck: the way back to My
	// flashcards and where you are, then the page's tabs.
	// crumbs: what follows "My flashcards", each { name, href?, fold? }, an
	// arrow before each (fold: decks left out, never cut short).
	// tabs: each { name, href, current, shortcut? }.
	// switcher: when the page shown can be turned to something else of the
	// same kind (a deck's Study, to a deck around it or inside it), an arrow after the
	// crumbs that opens the choice: { label, options }, each option
	// { name, href, depth, current }.
	let { crumbs, tabs, switcher = null } = $props();
	let switcherOpen = $state(false);
	// The choice is the tree as Move to shows it: each deck closed, but for
	// the way down to the deck shown and that deck itself, opened afresh each
	// time. A plus opens a deck where you are; a name goes there.
	let opened = $state(new SvelteSet());
	const wayDown = options => {
		const at = options.findIndex(option => option.current);
		if (at < 0) return [];
		const hrefs = [options[at].href];
		let depth = options[at].depth;
		for (let i = at - 1; i >= 0 && depth > 0; i--) {
			if (options[i].depth < depth) {
				hrefs.push(options[i].href);
				depth = options[i].depth;
			}
		}
		return hrefs;
	}
	// every deck is drawn, a closed one's with no height: the menu is as wide
	// as its longest name, and stays so as decks open and close
	let rows = $derived.by(() => {
		const options = switcher?.options ?? [];
		let closedAt = null;
		return options.map((option, i) => {
			const folded = closedAt !== null && option.depth > closedAt;
			const holds = (options[i + 1]?.depth ?? -1) > option.depth;
			if (!folded) closedAt = holds && !opened.has(option.href) ? option.depth : null;
			return { option, holds, folded };
		});
	});
	const toggle = href => {
		if (!opened.delete(href)) opened.add(href);
	}
	// in zen mode the bars stay while the choice is open (zen-state.svelte.js)
	const setOpen = open => {
		if (open) opened = new SvelteSet(wayDown(switcher.options));
		switcherOpen = open;
		zen.choosing = open;
	}
	$effect(() => () => { zen.choosing = false });

	// A tab's shortcut is a bare letter that jumps to it. It stands down
	// wherever the keyboard is already spoken for — a field that takes
	// typing, a card editor, or any modifier combo — the way study's own
	// e/h/1-4 do. A ticked box or a chosen pill takes no letters, so the
	// shortcuts go on working from those.
	const takesTyping = target =>
		target?.tagName === "TEXTAREA" || target?.isContentEditable
		|| (target?.tagName === "INPUT" && target.type !== "checkbox" && target.type !== "radio");
	const handleKeyDown = e => {
		// Escape closes an open choice and nothing else: zen mode stays
		if (e.key === "Escape" && switcherOpen) {
			setOpen(false);
			e.preventDefault();
			return;
		}
		// a modal owns the keyboard while it is up
		if (modalState.current || e.ctrlKey || e.metaKey || e.altKey) return;
		const tab = tabs.find(tab => tab.shortcut === e.key.toLowerCase());
		// already there, whatever else its link carries
		if (!tab || takesTyping(e.target) || page.url.pathname === tab.href.split("?")[0]) return;
		e.preventDefault();
		goto(tab.href);
	}

	// A crumb says its name in full on hover, but only while it is cut short:
	// the app's own tooltip (GlobalTooltip reads data-tip), kept in step with
	// whether the name fits as the bar is resized.
	const fullNameWhenCut = name => node => {
		const sync = () => {
			if (node.scrollWidth > node.clientWidth) node.dataset.tip = name;
			else delete node.dataset.tip;
		}
		const observer = new ResizeObserver(sync);
		observer.observe(node);
		sync();
		return () => observer.disconnect();
	}

	// The choice is a menu over the page, not part of it: it stops at the
	// window's bottom edge and scrolls itself, and opens on the deck shown.
	const fitToWindow = node => {
		const fit = () => {
			node.style.maxHeight = Math.max(120, window.innerHeight - node.getBoundingClientRect().top - 16) + "px";
		}
		fit();
		// the deck shown, in the middle of the list if it would be out of sight
		const current = node.querySelector("[aria-current]")?.closest(".option");
		const list = current?.parentElement;
		if (current && current.offsetTop + current.offsetHeight > list.clientHeight)
			list.scrollTop = current.offsetTop - (list.clientHeight - current.offsetHeight) / 2;
		window.addEventListener("resize", fit);
		window.addEventListener("scroll", fit, { passive: true });
		return () => {
			window.removeEventListener("resize", fit);
			window.removeEventListener("scroll", fit);
		}
	}
</script>

<svelte:window
	onkeydown={handleKeyDown}
	onmousedown={e => { if (switcherOpen && !e.target.closest?.(".switcher")) setOpen(false) }}
/>

<div class="deck-nav-container page-chrome" class:zen-hidden={zenHidden()}>
	<!-- Each name is a crumb of its own, cut short with an ellipsis when it
	     is long or the bar is tight, and then said in full on hover. -->
	<div class="breadcrumbs">
		<a href="/my-flashcards">My flashcards</a>
		{#each crumbs as crumb}
			<span>-></span>
			{#if crumb.fold}
				<span>{crumb.name}</span>
			{:else if crumb.href}
				<a class="crumb" href={crumb.href} {@attach fullNameWhenCut(crumb.name)}>{crumb.name}</a>
			{:else}
				<span class="crumb" {@attach fullNameWhenCut(crumb.name)}>{crumb.name}</span>
			{/if}
		{/each}
		{#if switcher}
			<span class="switcher">
				<button
					class="switcher-toggle"
					class:open={switcherOpen}
					aria-label={switcher.label}
					aria-haspopup="menu"
					aria-expanded={switcherOpen}
					onclick={() => setOpen(!switcherOpen)}
				></button>
				{#if switcherOpen}
					<div class="switcher-menu" role="menu" {@attach fitToWindow}>
						<ScrollArea style="padding: 4px; overscroll-behavior: contain">
						{#each rows as { option, holds, folded } (option.href)}
							<div class="option" class:folded style:padding-left="{6 + option.depth * 26}px">
								<button
									class="expander"
									class:open={opened.has(option.href)}
									class:empty={!holds}
									aria-label={`${opened.has(option.href) ? "Hide" : "Show"} the decks inside`}
									aria-expanded={opened.has(option.href)}
									tabindex={holds ? 0 : -1}
									onclick={() => toggle(option.href)}
								></button>
								<a
									role="menuitem"
									href={option.href}
									aria-current={option.current ? "true" : undefined}
									onclick={() => { holdBars(); setOpen(false) }}
								>
									<span class="option-name">{option.name}</span>
								</a>
							</div>
						{/each}
						</ScrollArea>
					</div>
				{/if}
			</span>
		{/if}
	</div>
	<div class="tabs">
		{#each tabs as tab}
			{@const at = tab.shortcut ? tab.name.toLowerCase().indexOf(tab.shortcut) : -1}
			<a href={tab.href} aria-current={tab.current}>
				{#if at >= 0}{tab.name.slice(0, at)}<u>{tab.name[at]}</u>{tab.name.slice(at + 1)}{:else}{tab.name}{/if}
				<!-- the app's own tooltip, not a title: the browser places
				     those itself and they land off the mark -->
				{#if tab.shortcut}
					<span class="tooltip" aria-hidden="true">Shortcut key: {tab.shortcut}</span>
				{/if}
			</a>
		{/each}
	</div>
</div>

<style>
	/* zen mode: the bar goes with the site bar above it, out of the flow
	   entirely — and comes back in it, so the card keeps its usual distance
	   from the chrome whenever the chrome is showing */
	.deck-nav-container.zen-hidden {
		display: none;
	}
	.deck-nav-container {
		display: flex;
		box-shadow: inset 0 -4px 6px -4px rgba(0, 0, 0, 0.2);
		align-items: center;
		padding-top: 5px;
		padding-left: 30px;
		gap: 20px;
		font-size: 0.95rem;
		line-height: 1.21rem;
	}
	.tabs {
		align-self: end;
		flex: none;
	}
	.tabs > a {
		display: inline-block;
		text-decoration: none;
		position: relative;
		color: black;
		background-color: white;
		border-radius: 4px 4px 0 0;
		cursor: pointer;
		margin-left: 5px;
		border: 1px solid #e3e1e1;
		border-bottom: none;
		padding: 0 20px;
		padding-top: 7px;
		padding-bottom: 5px;
	}
	/* the shortcut's line is as wide under an i as under an A */
	.tabs u {
		position: relative;
		text-decoration: none;
	}
	.tabs u::after {
		content: "";
		position: absolute;
		left: calc(50% - 4px);
		bottom: 0;
		width: 8px;
		height: 1px;
		background-color: currentColor;
	}
	.tabs [aria-current]:not([aria-current="false"]) {
		color: var(--accent-text) !important;
		background-color: var(--accent) !important;
	}
	.tabs > a:hover {
		background-color: rgba(0, 0, 0, 0.05);
	}
	/* the card type pills' tooltip, hung under the tab */
	.tabs .tooltip {
		position: absolute;
		top: calc(100% + 6px);
		left: 0;
		width: max-content;
		background-color: black;
		color: white;
		font-size: 13px;
		font-weight: 500;
		padding: 5px 10px;
		border-radius: 4px;
		opacity: 0;
		visibility: hidden;
		pointer-events: none;
		transition: opacity 100ms ease 300ms, visibility 0ms 300ms;
		z-index: 30;
	}
	.tabs > a:hover .tooltip {
		opacity: 1;
		visibility: visible;
	}
	/* the :active transform below makes the tab a stacking context, which
	   would trap the tooltip beneath the page — lift it while it can show */
	.tabs > a:hover,
	.tabs > a:active {
		z-index: 30;
	}
	/* the std-btn key press: the tab dips into its bottom edge while held */
	.tabs > a:active {
		transform: translateY(1px);
		padding-bottom: 4px;
		background-color: rgba(0, 0, 0, 0.08);
	}
	.tabs [aria-current]:not([aria-current="false"]):active {
		background-color: var(--accent-hover) !important;
	}
	/* the crumbs give way before the tabs do: each name shrinks to an
	   ellipsis, the arrows between them and the way home never */
	.breadcrumbs {
		display: flex;
		align-items: baseline;
		gap: 0.3em;
		min-width: 0;
		white-space: nowrap;
	}
	.breadcrumbs > * {
		flex: none;
	}
	.breadcrumbs .crumb {
		flex: 0 1 auto;
		min-width: 2.5em;
		max-width: 26ch;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.breadcrumbs a {
		color: black;
	}
	.breadcrumbs a:hover {
		color: blue;
	}
	/* The arrow after the crumbs that opens the choice of what the page is
	   turned to, and the list it opens: hung under the arrow and as long as
	   it needs to be, the page scrolling for it. */
	.switcher {
		position: relative;
		align-self: center;
	}
	.switcher-toggle {
		display: block;
		width: 18px;
		height: 18px;
		padding: 0;
		border: none;
		background: none;
		cursor: pointer;
	}
	.switcher-toggle::before {
		content: "";
		display: block;
		width: 9px;
		height: 9px;
		margin: auto;
		background-color: rgba(0, 0, 0, 0.5);
		clip-path: polygon(0 17%, 100% 17%, 50% 83%);
	}
	.switcher-toggle:hover::before,
	.switcher-toggle.open::before {
		background-color: black;
	}
	.switcher-menu {
		position: absolute;
		top: calc(100% + 4px);
		left: 0;
		z-index: 30;
		min-width: 180px;
		max-width: 420px;
		display: flex;
		flex-direction: column;
		background-color: white;
		border: 1px solid #ccc;
		border-radius: 4px;
		box-shadow: rgba(0, 0, 0, 0.15) 0 2px 8px;
	}
	/* a row: its plus, then its name, the whole row going to the deck but
	   for the plus */
	.option {
		position: relative;
		display: flex;
		align-items: baseline;
		padding-top: 4px;
		padding-bottom: 4px;
		padding-right: 12px;
		border-radius: 4px;
	}
	.option:hover {
		background-color: #f0f0f0;
	}
	.option.folded {
		height: 0;
		padding-top: 0;
		padding-bottom: 0;
		overflow: hidden;
		visibility: hidden;
	}
	.breadcrumbs .switcher-menu a {
		display: flex;
		min-width: 0;
		color: #404040;
		text-decoration: none;
	}
	.breadcrumbs .switcher-menu a::after {
		content: "";
		position: absolute;
		inset: 0;
	}
	.breadcrumbs .switcher-menu a:hover {
		color: #404040;
	}
	.expander {
		position: relative;
		z-index: 1;
		flex: none;
		width: 16px;
		height: 16px;
		margin-right: 4px;
		padding: 0;
		border: none;
		background: none;
		cursor: pointer;
		font: inherit;
		line-height: 16px;
		color: #404040;
	}
	.expander::before {
		content: "+";
	}
	.expander.open::before {
		content: "\2212";
	}
	.expander:hover {
		color: black;
	}
	.expander.empty {
		visibility: hidden;
	}
	/* the one being studied now */
	.switcher-menu a[aria-current="true"] {
		font-weight: 600;
	}
	.option-name {
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>
