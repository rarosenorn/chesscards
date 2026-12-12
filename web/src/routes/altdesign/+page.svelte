<script>
	// The study card in windows of several heights at once: the card's width
	// follows the room its board has, which is the window's height, so each
	// frame is a window that tall, the card in it sized as study sizes it.
	import { sampleCards } from "$lib/design-sample-card.js"

	const HEIGHTS = [750, 900, 1050, 1200, 1350];
	let shown = $state(sampleCards[0].id);
	let zenOn = $state(false);
	let widths = $state({});

	const frames = {};
	const onmessage = e => {
		if (e.origin !== location.origin || e.data?.cardWidth == null) return;
		const height = HEIGHTS.find(h => frames[h]?.contentWindow === e.source);
		if (height != null) widths[height] = e.data.cardWidth;
	};
</script>

<svelte:window {onmessage} />

<div class="alt-page">
	<div class="switch-bar">
		{#each sampleCards as c (c.id)}
			<button class:current={shown === c.id} onclick={() => shown = c.id}>{c.name}</button>
		{/each}
		<span class="spacer"></span>
		<label><input type="checkbox" bind:checked={zenOn} /> Zen</label>
	</div>
	{#each HEIGHTS as height (height)}
		<p class="frame-label">Window {height}px tall: card {widths[height] ?? "…"}px</p>
		<iframe
			title="Window {height}px tall"
			src="/altdesign/frame?card={shown}&zen={zenOn ? 1 : 0}"
			style:height="{height}px"
			bind:this={frames[height]}
		></iframe>
	{/each}
</div>

<style>
	.switch-bar {
		position: sticky;
		top: 0;
		z-index: 1;
		height: 38px;
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 0 16px;
		background-color: white;
		border-bottom: 1px solid rgba(0, 0, 0, 0.1);
		font-size: 0.85rem;
	}
	.switch-bar button {
		padding: 3px 10px;
		border: 1px solid #ddd;
		border-radius: 4px;
		background-color: white;
		cursor: pointer;
	}
	.switch-bar button.current {
		color: var(--accent-text);
		background-color: var(--accent);
		border-color: var(--accent);
	}
	.spacer {
		flex-grow: 1;
	}
	.frame-label {
		margin: 24px 16px 6px;
		font-size: 0.85rem;
		color: rgba(0, 0, 0, 0.55);
	}
	iframe {
		display: block;
		width: 100%;
		border: 0;
		border-top: 1px solid rgba(0, 0, 0, 0.15);
		border-bottom: 1px solid rgba(0, 0, 0, 0.15);
	}
</style>
