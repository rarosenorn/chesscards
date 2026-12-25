<script>
	import PayoutSettings from "$lib/components/PayoutSettings.svelte"

	let { data, form } = $props();
</script>

<PayoutSettings payouts={data.payouts} accountEmail={data.user.email} {form} />
