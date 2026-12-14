<script>
	// The study card in a window of a chosen height: the card's width follows
	// the room its board has, which is the window's height, so the frame is a
	// window that tall, the card in it sized as study sizes it. The page's own
	// top bar steps aside, as zen's does, so the frame's is the one in sight.
	import { onMount } from "svelte"
	import { sampleCards } from "$lib/design-sample-card.js"
	import { zen } from "$lib/zen-state.svelte.js"

	const HEIGHTS = [750, 900, 1050, 1200, 1350];
	let height = $state(900);
	let shown = $state(sampleCards[0].id);
	let zenOn = $state(false);
	let cardWidth = $state(null);
	let frame = $state();

	onMount(() => {
		const was = zen.on;
		zen.on = true;
		zen.studying = true;
		return () => { zen.on = was; zen.studying = false };
	});

	const onmessage = e => {
		if (e.origin === location.origin && e.source === frame?.contentWindow && e.data?.cardWidth != null)
			cardWidth = e.data.cardWidth;
	};
</script>

<svelte:window {onmessage} />

<div class="controls">
	<span class="label">Window</span>
	{#each HEIGHTS as h (h)}
		<button class:current={height === h} onclick={() => height = h}>{h}px</button>
	{/each}
	<span class="gap"></span>
	{#each sampleCards as c (c.id)}
		<button class:current={shown === c.id} onclick={() => shown = c.id}>{c.name}</button>
	{/each}
	<span class="gap"></span>
	<label><input type="checkbox" bind:checked={zenOn} /> Zen</label>
	<span class="spacer"></span>
	<span class="width">card {cardWidth ?? "…"}px</span>
</div>
<iframe
	bind:this={frame}
	title="A window {height}px tall"
	src="/carddesign/frame?card={shown}&zen={zenOn ? 1 : 0}"
	style:height="{height}px"
></iframe>

<style>
	:global(main:has(.controls)) {
		padding: 0;
	}
	.controls {
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 6px 16px;
		background-color: #333;
		color: white;
		font-size: 0.85rem;
	}
	.controls button {
		padding: 3px 10px;
		border: 1px solid #555;
		border-radius: 4px;
		background-color: #444;
		color: white;
		cursor: pointer;
	}
	.controls button.current {
		background-color: white;
		color: black;
	}
	.label {
		margin-right: 4px;
	}
	.gap {
		width: 16px;
	}
	.spacer {
		flex-grow: 1;
	}
	iframe {
		display: block;
		width: 100%;
		border: 0;
		border-bottom: 2px dashed #333;
	}
</style>
