<script>
	let { decks, here = null, top = false, chosen = $bindable(), open } = $props();

	const holds = i => decks[i].id !== here && (decks[i + 1]?.level ?? -1) > decks[i].level;
	const ancestry = id => {
		const at = decks.findIndex(deck => deck.id === id);
		const above = [];
		let level = decks[at]?.level ?? 0;
		for (let i = at - 1; i >= 0 && level > 0; i--) {
			if (decks[i].level < level) {
				above.push(decks[i].id);
				level = decks[i].level;
			}
		}
		return above;
	};
	let shown = $derived.by(() => {
		const rows = [];
		let closedAt = null;
		decks.forEach((deck, i) => {
			if (closedAt !== null && deck.level > closedAt) return;
			closedAt = holds(i) && !open.has(deck.id) ? deck.level : null;
			rows.push({ deck, holds: holds(i) });
		});
		return rows;
	});
	// closing the deck round the one chosen chooses it instead: what is lit
	// is what the popup's button does
	const toggle = id => {
		if (!open.delete(id)) open.add(id);
		else if (chosen && chosen !== id && ancestry(chosen).includes(id)) chosen = id;
	};
	const indent = deck => `${10 + (deck.level + (top ? 1 : 0)) * 26}px`;
</script>

{#snippet expander(holds, isOpen = false, onclick = () => {})}
	<button
		class="expander"
		class:open={isOpen}
		class:empty={!holds}
		aria-label={`${isOpen ? "Hide" : "Show"} the decks inside`}
		aria-expanded={isOpen}
		tabindex={holds ? 0 : -1}
		onmousedown={e => e.stopPropagation()}
		{onclick}
	></button>
{/snippet}

<div class="destinations" role="radiogroup">
	{#if top}
		<div class="destination" class:chosen={chosen === null}>
			{@render expander(false)}
			<button class="choice" role="radio" aria-checked={chosen === null} onclick={() => chosen = null}>Top of the list</button>
		</div>
	{/if}
	{#each shown as { deck, holds } (deck.id)}
		{#if deck.id === here}
			<div class="destination here" style:padding-left={indent(deck)}>
				{@render expander(false)}
				<span class="choice">{deck.name}</span>
			</div>
		{:else}
			<div class="destination" class:chosen={chosen === deck.id} style:padding-left={indent(deck)}>
				{@render expander(holds, open.has(deck.id), () => toggle(deck.id))}
				<button class="choice" role="radio" aria-checked={chosen === deck.id} onclick={() => chosen = deck.id}>{deck.name}</button>
			</div>
		{/if}
	{/each}
</div>

<style>
	/* the tree as it reads, the one chosen lit, the deck dimmed where it stands */
	.destinations {
		display: flex;
		flex-direction: column;
	}
	/* a long name wraps beside its plus, not under it */
	.destination {
		position: relative;
		display: flex;
		align-items: baseline;
		padding: 5px 10px;
		border-radius: 4px;
		color: #404040;
	}
	.destination:hover:not(.here) {
		background-color: #f0f0f0;
	}
	.destination.chosen,
	.destination.chosen:hover {
		background-color: var(--accent-subtle-strong);
	}
	.destination.here {
		opacity: 0.45;
	}
	.choice {
		flex: 1;
		padding: 0;
		border: none;
		background: none;
		text-align: left;
		font: inherit;
		color: inherit;
	}
	button.choice {
		cursor: pointer;
	}
	/* the whole row chooses, but for its plus */
	button.choice::after {
		content: "";
		position: absolute;
		inset: 0;
	}
	.expander {
		position: relative;
		z-index: 1;
		width: 16px;
		height: 16px;
		padding: 0;
		border: none;
		background: none;
		cursor: pointer;
		vertical-align: baseline;
		font: inherit;
		line-height: 16px;
		color: #404040;
	}
	.expander::before {
		content: "+";
	}
	.expander::after {
		content: "";
		position: absolute;
		inset: -8px -5px -8px -9px;
	}
	.expander.open::before {
		content: "\2212";
	}
	.expander:hover {
		color: black;
	}
	.expander.empty {
		visibility: hidden;
	}
</style>
