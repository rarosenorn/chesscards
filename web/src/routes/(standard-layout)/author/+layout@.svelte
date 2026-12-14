<script>
	import { page } from "$app/state"
	import StandardLayout from "$lib/components/StandardLayout.svelte"

	let { children } = $props();

	const tabs = [["Decks", "/author"], ["Sales", "/author/sales"], ["Payouts", "/author/payouts"]];
</script>

<StandardLayout>
	{#snippet headerActions()}
		<nav class="tabs author-tabs">
			{#each tabs as [name, href]}
				<a {href} aria-current={page.url.pathname === href ? "page" : undefined}>{name}</a>
			{/each}
		</nav>
	{/snippet}
	{@render children()}
</StandardLayout>

<style>
	:global(.page-heading:has(> .author-tabs) > h1) {
		margin-bottom: 10px;
	}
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
