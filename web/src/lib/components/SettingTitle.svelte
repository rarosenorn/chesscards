<script>
	// A setting's title, which opens its explanation (the children) in a
	// popover, as Anki's do.
	let { title, id, children } = $props();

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

<h3 {id}><button type="button" bind:this={toggle} aria-expanded={open} onclick={() => open = !open}>{title}<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="8.5" /><path d="M7.6 7.9a2.4 2.4 0 1 1 3.6 2.1c-.8.45-1.2.9-1.2 1.7" /><path d="M10 14.3v.01" stroke-width="2" /></svg></button></h3>
{#if open}
	<div class="menu-panel explanation" bind:this={panel}>{@render children()}</div>
{/if}

<style>
	button {
		padding: 0;
		border: none;
		background: none;
		font: inherit;
		color: inherit;
		cursor: pointer;
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	svg {
		color: rgba(0, 0, 0, 0.45);
	}
	button:hover svg,
	button[aria-expanded="true"] svg {
		color: black;
	}
	/* no top or left: it stands at the top of its section, which it does not
	   push down, and its margin takes it below the title */
	.explanation {
		position: absolute;
		z-index: 30;
		margin-top: 30px;
		width: 520px;
		max-width: calc(100vw - 60px);
		box-sizing: border-box;
		padding: 10px 14px;
		font-size: 0.9rem;
		color: rgba(0, 0, 0, 0.8);
	}
	.explanation :global(p) {
		margin: 0;
	}
	.explanation :global(p + p) {
		margin-top: 8px;
	}
</style>
