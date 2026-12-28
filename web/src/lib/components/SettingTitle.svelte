<script>
	// A setting's title and the one line under it. The title opens the full
	// explanation (the children) in a popover over that line, as Anki's do.
	let { title, id, note, children } = $props();

	let open = $state(false);
	let toggle = $state();
	let panel = $state();

	const handleKeyDown = e => {
		if (e.key !== "Escape" || !open) return;
		open = false;
		toggle.focus();
		e.preventDefault();
	};
</script>

<svelte:window
	onkeydown={handleKeyDown}
	onmousedown={e => { if (open && !toggle.contains(e.target) && !panel.contains(e.target)) open = false }}
/>

<h3 {id}><button type="button" bind:this={toggle} aria-expanded={open} onclick={() => open = !open}>{title}</button></h3>
<div class="note">
	{note}
	{#if open}
		<div class="menu-panel explanation" bind:this={panel}>{@render children()}</div>
	{/if}
</div>

<style>
	button {
		padding: 0;
		border: none;
		background: none;
		font: inherit;
		color: inherit;
		cursor: pointer;
		text-decoration: underline dashed 1px rgba(0, 0, 0, 0.4);
		text-underline-offset: 4px;
	}
	button:hover,
	button[aria-expanded="true"] {
		text-decoration-color: black;
	}
	.note {
		position: relative;
		/* the explanation is as wide, however short the line */
		align-self: stretch;
		margin-top: -6px;
		max-width: 65ch;
		font-size: 0.9rem;
		color: rgba(0, 0, 0, 0.6);
	}
	.explanation {
		position: absolute;
		top: 0;
		left: 0;
		z-index: 30;
		width: 100%;
		box-sizing: border-box;
		padding: 10px 14px;
		color: rgba(0, 0, 0, 0.8);
	}
	.explanation :global(p) {
		margin: 0;
	}
	.explanation :global(p + p) {
		margin-top: 8px;
	}
</style>
