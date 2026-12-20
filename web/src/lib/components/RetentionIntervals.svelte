<script>
	// What a desired retention means in days: the waits a new card goes
	// through when every answer is Good (lib/retention.js). Nothing while the
	// retention typed is not one.
	import { goodIntervals, shortWait } from "$lib/retention.js"
	let { retention, weights = null } = $props();
	const waits = $derived(retention ? goodIntervals(retention, weights).map(shortWait) : null);
</script>

{#if waits}
	<p class="intervals">Pressing Good every time: {waits.join(", ")}</p>
{/if}

<style>
	.intervals {
		margin: 8px 0 0 0;
		font-size: 0.9rem;
		color: rgba(0, 0, 0, 0.65);
	}
</style>
