<script>
	// the Study 1 trial: the same study, the window itself the card
	import Study from "$lib/components/Study.svelte"

	let { data } = $props();
</script>

<Study full fsrsParameters={data.fsrsParameters} refitted={data.refitted} desiredRetention={data.desiredRetention} />
