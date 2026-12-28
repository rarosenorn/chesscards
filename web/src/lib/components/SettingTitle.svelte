<script>
	// A setting's title, which opens its explanation (the children) in a
	// popover, as Anki's do.
	let { title, id, children } = $props();

	let open = $state(false);
	let toggle = $state();
	let panel = $state();

	const closeOutside = e => { if (open && !toggle.contains(e.target) && !panel.contains(e.target)) open = false };
	const handleKeyDown = e => {
		if (e.key !== "Escape" || !open) return;
		open = false;
		toggle.focus();
		e.preventDefault();
	};
</script>

<svelte:window
	onkeydown={handleKeyDown}
	onmousedown={closeOutside}
	onfocusin={closeOutside}
/>

<h3 {id}><button type="button" bind:this={toggle} aria-expanded={open} onclick={() => open = !open}>{title}</button></h3>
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
		cursor: help;
	}
	button:hover,
	button:focus-visible,
	button[aria-expanded="true"] {
		text-decoration: underline dotted rgba(0, 0, 0, 0.5);
		text-underline-offset: 4px;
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
