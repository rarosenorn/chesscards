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
		<nav class="tabs index-tabs page-chrome">
			{#each tabs as [name, href]}
				<a href={href === "/author/sales" ? href + salesSearch : href} aria-current={tabsUrl.pathname === href ? "page" : undefined}>{name}</a>
			{/each}
		</nav>
	{/snippet}
	{@render children()}
</StandardLayout>

<style>
	/* standing on the heading's lower edge, opening into the white page */
	.tabs {
		--index-tabs-page: white;
		margin-bottom: -16px;
		margin-left: 25px;
		margin-right: auto;
	}
</style>
