<script>
	import PayoutSettings from "$lib/components/PayoutSettings.svelte"

	let { data, form } = $props();
</script>

{#if data.payouts}
	<PayoutSettings payouts={data.payouts} accountEmail={data.user.email} {form} />
{:else}
	<p class="empty">Payouts start once you have a paid deck on the marketplace.</p>
{/if}

<style>
	.empty {
		margin: 0;
		color: rgba(0, 0, 0, 0.75);
	}
</style>
