<script>
	import { untrack } from "svelte"
	import { navigating } from "$app/state"

	const DELAY = 150;

	let visible = $state(false);
	let finishing = $state(false);
	let width = $state(0);
	let showTimer;
	let hideTimer;

	const start = () => {
		clearTimeout(hideTimer);
		if (visible && !finishing) return;
		finishing = false;
		visible = false;
		clearTimeout(showTimer);
		showTimer = setTimeout(() => {
			width = 0;
			visible = true;
			requestAnimationFrame(() => requestAnimationFrame(() => width = 85));
		}, DELAY);
	}

	const finish = () => {
		clearTimeout(showTimer);
		if (!visible) return;
		finishing = true;
		width = 100;
		hideTimer = setTimeout(() => {
			visible = false;
			finishing = false;
			width = 0;
		}, 300);
	}

	const active = $derived(Boolean(navigating.to));

	$effect(() => {
		const on = active;
		untrack(() => on ? start() : finish());
	});

	$effect(() => () => {
		clearTimeout(showTimer);
		clearTimeout(hideTimer);
	});
</script>

{#if visible}
	<div class="bar" class:finishing style:width="{width}%"></div>
{/if}

<style>
	.bar {
		position: fixed;
		top: 0;
		left: 0;
		z-index: 2000;
		height: 2px;
		background-color: var(--accent);
		pointer-events: none;
		transition: width 8s cubic-bezier(0.05, 0.7, 0.1, 1);
	}
	.bar.finishing {
		opacity: 0;
		transition: width 0.15s ease-out, opacity 0.15s ease-out 0.15s;
	}
</style>
