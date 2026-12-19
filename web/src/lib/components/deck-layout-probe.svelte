<script>
	import { getContext, onMount } from "svelte"

	// a page under the deck layout, for its tests: says it was mounted, and
	// hands over what the layout keeps for the deck's pages and the deck it
	// was given as it started
	let { onMounted } = $props();
	const drafts = getContext("cardDrafts");
	const deckAtStart = getContext("deck")?.id;
	onMount(() => onMounted?.(drafts, deckAtStart));
</script>

<p class="probe"></p>
