<script>
	import { page } from "$app/state"
	import StandardLayout from "$lib/components/StandardLayout.svelte"
	import { markedUrl } from "$lib/marked-url.js"

	let { children } = $props();

	const tabs = [["Decks", "/author"], ["Sales", "/author/sales"], ["Payouts", "/author/payouts"]];
	// back on Sales, the period and deck last shown there, while in the dashboard
	let tabsUrl = $derived(markedUrl(url => tabs.some(([, href]) => url.pathname === href)));
	let salesSearch = $state("");
	$effect(() => {
		if (page.url.pathname === "/author/sales") salesSearch = page.url.search;
	});
</script>

<!-- wider than the usual page: Sales has nine columns of money -->
<StandardLayout width={1100}>
	{#snippet headerActions()}
		<nav class="tabs page-chrome">
			{#each tabs as [name, href]}
				<a href={href === "/author/sales" ? href + salesSearch : href} aria-current={tabsUrl.pathname === href ? "page" : undefined}>{name}</a>
			{/each}
		</nav>
	{/snippet}
	{@render children()}
</StandardLayout>

<style>
	/* the deck pages' tabs, standing on the heading's lower edge */
	.tabs {
		align-self: end;
		margin-bottom: -15px;
		margin-left: 25px;
		margin-right: auto;
		display: flex;
		gap: 5px;
	}
	.tabs > a {
		color: black;
		text-decoration: none;
		background-color: white;
		border: 1px solid #e3e1e1;
		border-bottom: none;
		border-radius: 4px 4px 0 0;
		padding: 6px 16px 3px 16px;
	}
	.tabs > a:hover {
		background-color: rgba(0, 0, 0, 0.05);
	}
	.tabs > a:active {
		transform: translateY(1px);
		padding-bottom: 2px;
		background-color: rgba(0, 0, 0, 0.08);
	}
	.tabs > a[aria-current] {
		color: var(--accent-text);
		background-color: var(--accent);
	}
	.tabs > a[aria-current]:active {
		background-color: var(--accent-hover);
	}
</style>
