<script>
	import { onMount } from "svelte"
	import { SvelteSet } from "svelte/reactivity"
	import { modalState } from "$lib/modals.svelte.js"
	import FlashcardBrowse from "./FlashcardBrowse.svelte"

	// A marketplace deck's sample cards, each under its number and type,
	// on a grey panel inside the white page: a card looks as it does in study,
	// and where one ends and the next begins is seen. As in study its back is
	// hidden until Show, or until its interactive boards are played; an article has no back.
	// open: every back there from the start, for an admin reading them all
	let { cards, open = false } = $props();

	const TYPES = { basic: "Basic", puzzle: "Puzzle", article: "Article" };

	let shown = new SvelteSet();
	const turns = card => !open && card.card_type !== "article";

	// The card the keyboard is on: the one in the middle of the window as the
	// page scrolls (the one above, with a gap there), or the one last clicked
	// or tabbed into. The keys below are for it, and the arrow keys step its
	// board. None while the page is not yet down at the cards, where Space
	// scrolls as ever.
	let sections = $state([]);
	let activeId = $state(null);
	// its board is not given the focus while a button or link has it, or Tab
	// would be taken off what it had just reached
	let boardsId = $state(null);
	const activate = id => {
		activeId = id;
		const focused = document.activeElement;
		const board = focused?.closest(".board-wrapper");
		const elsewhere = board && board.closest("section") !== sections[cards.findIndex(card => card.id === id)];
		const box = elsewhere && board.getBoundingClientRect();
		const gone = box && (box.bottom <= 0 || box.top >= window.innerHeight);
		// (a board focused by anything but Tab is marked so)
		const tabbed = focused === board ? board && !board.classList.contains("pointer-focus") : focused?.matches("button, a");
		if (tabbed && !gone) return;
		// or the arrows would step a board scrolled past, not the page
		if (elsewhere) focused.blur();
		boardsId = id;
	}
	const followScroll = () => {
		const middle = window.innerHeight / 2;
		const boxes = cards.map((_, i) => sections[i].getBoundingClientRect());
		const at = boxes.at(-1)?.bottom >= middle ? boxes.findLastIndex(box => box.top <= middle) : -1;
		// the first is taken as soon as all of it is in the window
		if (at < 0 && boxes[0]?.top > middle && boxes[0].bottom <= window.innerHeight) activate(cards[0].id);
		else activate(cards[at]?.id ?? null);
	}
	onMount(followScroll);

	const behavior = () => matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
	// the next card, in the middle of the window, or from its top if it is
	// taller than that
	const goToNext = card => {
		const next = sections[cards.indexOf(card) + 1];
		next?.scrollIntoView({
			block: next.getBoundingClientRect().height > window.innerHeight ? "start" : "center",
			behavior: behavior()
		});
	}

	// study's keys: Space shows the back and then goes on to the next card, H
	// hides it. An article it scrolls down a window at a time, stopping at
	// its end, and then goes on to the next card, all of it.
	const handleKey = e => {
		if (open || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || modalState.current) return;
		if (e.target.isContentEditable || e.target.closest?.("input, textarea, select")) return;
		const card = cards.find(card => card.id === activeId);
		if (!card) return;
		if (e.key === "h" || e.key === "H") {
			shown.delete(card.id);
			return;
		}
		if (e.key !== " " || e.shiftKey) return;
		// a button the keyboard is on is pressed as ever, but not a board's:
		// one of its moves was clicked, and Space is the card's, as in study
		if (e.target.closest?.("button, a, summary") && !e.target.closest(".board-wrapper")) return;
		e.preventDefault();
		const below = sections[cards.indexOf(card)].getBoundingClientRect().bottom - window.innerHeight;
		if (!turns(card) && below > 0) {
			window.scrollBy({ top: Math.min(below + 16, window.innerHeight * 0.85), behavior: behavior() });
			return;
		}
		if (e.repeat) return;
		if (turns(card) && !shown.has(card.id)) shown.add(card.id);
		else goToNext(card);
	}
	// clicked, the button does not keep the focus: Space is for the card
	// scrolled to next, not for this button again
	const press = (e, act) => {
		act();
		if (e.detail > 0) e.currentTarget.blur();
	}
</script>

<svelte:window onscroll={followScroll} onresize={followScroll} onkeydown={handleKey} />

<div class="sample-cards">
	{#each cards as card, i (card.id)}
		<!-- svelte-ignore a11y_no_static_element_interactions -- a click only says which card the keyboard is on -->
		<section class:active={activeId === card.id} data-boards-idle={activeId === card.id ? undefined : ""} bind:this={sections[i]} onpointerdown={() => activate(card.id)} onfocusin={() => activeId = card.id}>
			<h3>{i + 1}/{cards.length} - Card type: {TYPES[card.card_type] ?? TYPES.basic}</h3>
			{#snippet turn()}
				<div class="foot">
					{#if !shown.has(card.id)}
						<button type="button" class="std-btn turn" title="Shortcut key: Space" onclick={() => shown.add(card.id)}>Show</button>
					{:else}
						{#if i < cards.length - 1}
							<button type="button" class="std-btn turn" title="Shortcut key: Space" onclick={e => press(e, () => goToNext(card))}>Next</button>
						{/if}
						<button type="button" class="std-btn turn" title="Shortcut key: h" onclick={() => shown.delete(card.id)}>Hide</button>
					{/if}
				</div>
			{/snippet}
			<FlashcardBrowse {card} fitted active={boardsId === card.id} hidden={turns(card) && !shown.has(card.id)} onReveal={() => shown.add(card.id)} footer={turns(card) ? turn : null} />
		</section>
	{/each}
</div>

<style>
	.sample-cards {
		display: flex;
		flex-direction: column;
		gap: 32px;
		/* as wide as the line under the tabs */
		margin: 20px -5px 0 -5px;
		padding: 26px 30px 36px 30px;
		background-color: #efefef;
	}
	.turn {
		min-width: 90px;
	}
	/* on the card's floor, whatever its height */
	.foot {
		display: flex;
		gap: 12px;
		margin-top: auto;
		padding-top: 24px;
	}
	/* over the card's left edge, a little in */
	h3 {
		box-sizing: border-box;
		width: 100%;
		max-width: var(--flashcard-width);
		margin: 0 auto;
		padding: 0 0 5px 4px;
		font-size: 0.875rem;
		font-weight: 500;
		color: rgba(0, 0, 0, 0.65);
	}
	section {
		scroll-margin-top: 16px;
	}
	section.active > h3 {
		color: black;
	}
	/* the gap spaces the cards here, not the margins of their own */
	section > :global(.card-surface.card-surface) {
		margin-top: 0;
		margin-bottom: 0;
	}
</style>
