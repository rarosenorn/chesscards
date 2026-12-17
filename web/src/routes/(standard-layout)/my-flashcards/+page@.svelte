<script>
	import MenuIcon from "$lib/components/MenuIcon.svelte"
	import { SvelteSet } from "svelte/reactivity"
	import { confirmModal, settleModal } from "$lib/modals.svelte.js"
	import Heatmap from "$lib/components/Heatmap.svelte"
	import StandardLayout from "$lib/components/StandardLayout.svelte"
	import Wheel from "$lib/icons/Wheel.svelte"
	import { invalidateAll } from "$app/navigation"
	import { deckSubtree } from "$lib/deck-tree.js"
	import { createDeck, renameDeck, moveDeck, flattenDeck } from "./decks.remote.js"
	let { data } = $props();

	// Every deck of the user's as one tree, in reading order (decks.getListing):
	// their own, the marketplace decks they have taken, and the decks inside
	// those. A row knows its level, whether it holds decks, and the counts
	// of everything under it.
	let rows = $derived(data.decks);
	let byId = $derived(new Map(rows.map(row => [row.id, row])));
	// a marketplace deck taken, and a deck inside one, which is not the
	// user's to rearrange
	const isTaken = row => row.bought && row.id === row.instance_id;
	const isInsideTaken = row => row.bought && row.id !== row.instance_id;
	const childrenOf = row => rows.filter(other => other.parent_id === row.id);

	// A deck that holds decks opens to show them, and they open the same way,
	// level by level. Which ones are open is the reader's own business, kept
	// in this browser from one visit to the next.
	const EXPANDED_KEY = "chesscards:expanded-decks";
	const storedExpanded = () => {
		try { return JSON.parse(localStorage.getItem(EXPANDED_KEY) ?? "[]"); } catch { return []; }
	}
	let expanded = $state(new SvelteSet());
	// read after mount: the server renders every deck closed
	$effect(() => { expanded = new SvelteSet(storedExpanded()); });
	const keepExpanded = () => {
		try { localStorage.setItem(EXPANDED_KEY, JSON.stringify([...expanded])); } catch {}
	}
	const toggleExpanded = id => {
		if (!expanded.delete(id)) expanded.add(id);
		keepExpanded();
	}
	const expand = id => {
		expanded.add(id);
		keepExpanded();
	}
	// a deck and the decks it sits in, up to the top
	const ancestry = id => {
		const ids = [];
		for (let at = byId.get(id); at; at = byId.get(at.parent_id)) ids.push(at.id);
		return ids;
	}

	const REFRESH_MS = 10 * 60 * 1000;
	$effect(() => {
		const refresh = () => {
			if (document.visibilityState === "visible" && !drag?.started) invalidateAll();
		};
		const id = setInterval(refresh, REFRESH_MS);
		document.addEventListener("visibilitychange", refresh);
		return () => {
			clearInterval(id);
			document.removeEventListener("visibilitychange", refresh);
		};
	});

	// the rows that show: each level only under an open row, so a closed deck
	// keeps everything inside it out of the list
	let visible = $derived.by(() => {
		const shown = [];
		let closedAt = null;
		for (const row of rows) {
			if (closedAt !== null && row.level > closedAt) continue;
			closedAt = row.holdsDecks && !expanded.has(row.id) ? row.level : null;
			shown.push(row);
		}
		return shown;
	});

	// --- names ---
	// A deck is named at birth and when renamed through the same field in a
	// modal: a name the server refuses (taken among its siblings, too long)
	// is asked for again, with what was wrong said under the field and what
	// was typed still in it.
	let naming = $state({ value: "", error: null });
	const askName = async ({ title, value = "", confirmLabel, save }) => {
		naming.value = value;
		naming.error = null;
		while (await confirmModal({ title, body: nameField, confirmLabel })) {
			try {
				await save(naming.value);
				return;
			} catch (err) {
				naming.error = err?.body?.message ?? "That did not work. Try again.";
			}
		}
	}

	const createAtTop = () => askName({
		title: "Create deck", confirmLabel: "Create",
		save: async name => { await createDeck({ name }); await invalidateAll(); }
	});
	const createInside = row => askName({
		title: "Create deck", confirmLabel: "Create",
		save: async name => { await createDeck({ name, parentId: row.id }); expand(row.id); await invalidateAll(); }
	});
	const rename = row => askName({
		title: "Rename deck", value: row.name, confirmLabel: "Rename",
		save: async name => { await renameDeck({ id: row.id, name }); await invalidateAll(); }
	});

	// --- what goes, and what stays ---
	const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
	// the marketplace decks taken that sit under a deck, which are not its
	// to flatten away
	const takenUnder = row => rows.filter(other => isTaken(other) && other.id !== row.id && deckSubtree(rows, row.id).has(other.id));
	// the cards under a deck that are the user's own
	const ownCardsUnder = row => row.total - takenUnder(row).reduce((sum, taken) => sum + taken.total, 0);
	const ownDecksInside = row => rows.filter(other => !other.bought && other.id !== row.id && deckSubtree(rows, row.id).has(other.id)).length;

	// Flattening: the decks inside a deck are taken away and every card in
	// them becomes the deck's own, in order. The grouping cannot be put back,
	// so it is always asked about first, in words that say what goes and what
	// stays.
	const flatten = async row => {
		const inside = ownDecksInside(row);
		const ownCards = row.total - childrenOf(row).reduce((sum, child) => sum + child.total, 0);
		const moving = ownCardsUnder(row) - ownCards;
		const taken = takenUnder(row).length;
		const confirmed = await confirmModal({
			title: "Flatten deck",
			message: `This removes the ${plural(inside, "deck")} inside "${row.name}". `
				+ (moving === 0 ? "There are no cards in them." : `The ${plural(moving, "card")} in them stay${moving === 1 ? "s" : ""}, in the same order, directly in "${row.name}".`)
				+ (taken ? ` The marketplace ${taken === 1 ? "deck" : "decks"} inside stay${taken === 1 ? "s" : ""}, directly in it.` : ""),
			confirmLabel: "Flatten"
		});
		if (!confirmed) return;
		await flattenDeck({ id: row.id });
		await invalidateAll();
	}

	// Move to: the same move as a drag, picked from the tree — for a long
	// list, and for a phone, where dragging is awkward. Anywhere of the
	// user's own but inside the deck itself. The tree opens and closes as
	// the list does, apart from it: closed, but for the way down to where
	// the deck stands, which shows there dimmed, as a deck in hand does.
	let moving = $state({ row: null, to: null, open: new SvelteSet() });
	let destinations = $derived.by(() => {
		if (!moving.row) return [];
		const inside = deckSubtree(rows, moving.row.id);
		return rows.filter(row => row.id === moving.row.id || (!row.bought && !inside.has(row.id)));
	});
	const holdsDestinations = row => row.id !== moving.row?.id && destinations.some(other => other.parent_id === row.id);
	let shownDestinations = $derived.by(() => {
		const shown = [];
		let closedAt = null;
		for (const row of destinations) {
			if (closedAt !== null && row.level > closedAt) continue;
			closedAt = holdsDestinations(row) && !moving.open.has(row.id) ? row.level : null;
			shown.push(row);
		}
		return shown;
	});
	// closing the deck round the one chosen chooses it instead: what is lit
	// is what Move does
	const toggleDestination = id => {
		if (!moving.open.delete(id)) moving.open.add(id);
		else if (moving.to && moving.to !== id && ancestry(moving.to).includes(id)) moving.to = id;
	}
	const moveTo = async row => {
		moving = { row, to: undefined, open: new SvelteSet(ancestry(row.parent_id)) };
		if (!await confirmModal({ title: `Move ${row.name}`, body: destinationField, width: 770, confirmLabel: "Move" })) return;
		if (moving.to === undefined) return;
		try {
			await moveDeck({ id: row.id, parentId: moving.to, index: null });
		} catch (err) {
			await confirmModal({ title: "Could not move the deck", message: err?.body?.message ?? "That did not work. Try again.", confirmLabel: "OK" });
			return;
		}
		// the list opens the whole way down to where the deck went
		for (const id of moving.to ? ancestry(moving.to) : []) expanded.add(id);
		keepExpanded();
		await invalidateAll();
	}

	// --- the deck's menu ---
	// The wheel at the end of a row opens it, and so does a right-click on
	// the row. What a row offers depends on whose it is: a deck of the user's
	// own all of it, a marketplace deck taken only where it sits, and a deck
	// inside one nothing.
	let menu = $state(null);
	const menuItems = row => {
		if (isInsideTaken(row)) return [];
		if (isTaken(row)) return ["move"];
		// flattening takes away the user's own decks inside; marketplace decks stay
		return ["rename", "move", "create", ...(ownDecksInside(row) ? ["flatten"] : [])];
	}
	// Flatten, which cannot be undone, stands apart at the bottom
	const apart = item => item === "flatten";
	const openMenu = (row, x, y) => {
		if (menuItems(row).length === 0) return;
		menu = { row, x, y };
	}
	const handleRowContextMenu = (e, row) => {
		if (menuItems(row).length === 0) return;
		e.preventDefault();
		openMenu(row, e.clientX, e.clientY);
	}
	const fromMenu = act => {
		const { row } = menu;
		menu = null;
		act(row);
	}

	// --- dragging ---
	// A row is dragged to another place: onto a deck of the user's own to go
	// inside it (the deck lights up), or between rows to sit there at their
	// level (a line shows where) — between the top-level rows, at the top of
	// the list. Past the last row is the end of the top. Never into itself or
	// anything inside it, and nothing goes inside a marketplace deck. A press
	// only becomes a drag once the pointer has moved, so a click still opens
	// the deck.
	let drag = $state(null);
	let justDragged = false;

	const handleRowMouseDown = (e, row) => {
		if (e.button !== 0 || isInsideTaken(row)) return;
		// no native link drag or text selection; the click still lands
		e.preventDefault();
		drag = {
			row, started: false, within: deckSubtree(rows, row.id),
			startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY,
			// { targetId, zone: "before" | "after" | "inside" | "end", parentId, index }
			drop: null
		};
	}

	// where letting go over this row would put the deck in hand
	const dropOn = (target, part) => {
		// a marketplace deck takes nothing inside: before or after it — but
		// only before it while it is open, where just under it is the first
		// of its own decks, not the place after it
		const zone = target.bought
			? (part < 0.5 || (target.holdsDecks && expanded.has(target.id)) ? "before" : "after")
			: part < 0.25 ? "before" : part > 0.75 ? "after" : "inside";
		if (zone === "inside") return { targetId: target.id, zone, parentId: target.id, index: null };
		// just under an open deck that holds decks reads as the first deck inside it
		if (zone === "after" && !target.bought && target.holdsDecks && expanded.has(target.id)) {
			return { targetId: target.id, zone, parentId: target.id, index: 0 };
		}
		const parentId = target.parent_id ?? null;
		const siblings = rows.filter(row => (row.parent_id ?? null) === parentId && row.id !== drag.row.id);
		return { targetId: target.id, zone, parentId, index: siblings.indexOf(target) + (zone === "after" ? 1 : 0) };
	}

	const handleWindowMouseMove = e => {
		if (!drag) return;
		drag.x = e.clientX;
		drag.y = e.clientY;
		if (!drag.started) {
			if (Math.abs(e.clientX - drag.startX) + Math.abs(e.clientY - drag.startY) <= 5) return;
			drag.started = true;
		}
		const under = document.elementFromPoint(e.clientX, e.clientY)?.closest("tr[data-row-id]");
		const target = under && byId.get(under.dataset.rowId);
		if (target) {
			if (drag.within.has(target.id) || isInsideTaken(target)) {
				drag.drop = null;
				return;
			}
			const rect = under.getBoundingClientRect();
			drag.drop = dropOn(target, (e.clientY - rect.top) / rect.height);
			return;
		}
		// past the last row, within the table's width: the end of the top
		const table = document.querySelector("table.decks");
		const last = table?.querySelector("tbody tr:last-child")?.getBoundingClientRect();
		const box = table?.getBoundingClientRect();
		drag.drop = last && box && e.clientY > last.bottom && e.clientY < last.bottom + 60
			&& e.clientX > box.left && e.clientX < box.right
			? { targetId: null, zone: "end", parentId: null, index: null }
			: null;
	}

	// A gap between two rows has one line, whichever of the two the pointer
	// is on: it is drawn along the lower row's top edge (along the last row's
	// bottom at the end, and along the upper row's bottom when the lower one
	// is in hand). It starts where a deck at the level it would land at starts.
	const zoneOf = row => drag?.started && drag.drop?.targetId === row.id ? drag.drop.zone : null;
	const landingLevel = row => drag.drop.parentId === row.id ? row.level + 1 : row.level;
	const lifted = row => drag?.started && drag.within.has(row.id);
	const dropLineAt = i => {
		const row = visible[i], above = visible[i - 1], below = visible[i + 1];
		if (zoneOf(row) === "before") return { side: "above", level: landingLevel(row) };
		if (above && zoneOf(above) === "after" && !lifted(row)) return { side: "above", level: landingLevel(above) };
		if (zoneOf(row) === "after" && (!below || lifted(below))) return { side: "below", level: landingLevel(row) };
		return null;
	}

	const handleWindowMouseUp = async () => {
		const d = drag;
		if (!d) return;
		drag = null;
		if (!d.started) return;
		// the mouseup can still turn into a click on the row it ends over
		justDragged = true;
		setTimeout(() => justDragged = false);
		if (!d.drop) return;
		try {
			await moveDeck({ id: d.row.id, parentId: d.drop.parentId, index: d.drop.index });
		} catch (err) {
			await confirmModal({ title: "Could not move the deck", message: err?.body?.message ?? "That did not work. Try again.", confirmLabel: "OK" });
			return;
		}
		if (d.drop.parentId) expand(d.drop.parentId);
		await invalidateAll();
	}
</script>

<svelte:window
	onmousemove={handleWindowMouseMove}
	onmouseup={handleWindowMouseUp}
	onmousedown={() => { menu = null }}
	onkeydown={e => { if (e.key === "Escape") { menu = null; drag = null } }}
/>

<!-- The plus that opens a row onto the decks inside it, a minus once it is
     open (as Anki has them). It is there only for a row that holds decks;
     the name keeps its place either way. -->
{#snippet expander(holds, open = false, toggle = () => {})}
	<button
		class="expander"
		class:open
		class:empty={!holds}
		aria-label={`${open ? "Hide" : "Show"} the decks inside`}
		aria-expanded={open}
		tabindex={holds ? 0 : -1}
		onmousedown={e => e.stopPropagation()}
		onclick={toggle}
	></button>
{/snippet}

<!-- anki's three columns -->
{#snippet counts(of)}
	<td class="count new" class:none={of.new == 0}>{of.new}</td>
	<td class="count learn" class:none={of.learn == 0}>{of.learn}</td>
	<td class="count review" class:none={of.review == 0}>{of.review}</td>
{/snippet}

<!-- the deck in hand, saying where letting go would put it when that is
     inside another -->
{#if drag?.started}
	<div class="drag-ghost" style="left: {drag.x + 14}px; top: {drag.y + 10}px">
		{#if drag.drop?.zone === "inside"}
			{drag.row.name} → {byId.get(drag.drop.targetId)?.name}
		{:else}
			{drag.row.name}
		{/if}
	</div>
{/if}

{#if menu}
	<div
		class="context-menu menu-panel"
		role="menu"
		tabindex="-1"
		style="left: {menu.x}px; top: {menu.y}px"
		onmousedown={e => e.stopPropagation()}
	>
		{#each menuItems(menu.row) as item, i}
			{#if i > 0 && apart(item) !== apart(menuItems(menu.row)[i - 1])}
				<div class="menu-separator" role="separator"></div>
			{/if}
			{#if item === "create"}
				<button onclick={() => fromMenu(createInside)}><MenuIcon name="create" />Create subdeck</button>
			{:else if item === "rename"}
				<button onclick={() => fromMenu(rename)}><MenuIcon name="edit" />Rename</button>
			{:else if item === "flatten"}
				<button onclick={() => fromMenu(flatten)}><MenuIcon name="flatten" />Flatten</button>
			{:else if item === "move"}
				<button onclick={() => fromMenu(moveTo)}><MenuIcon name="move" />Move to</button>
			{/if}
		{/each}
	</div>
{/if}

<!-- the name asked for in the modal that makes or renames a deck; Enter in
     the field confirms -->
{#snippet nameField()}
	<div class="name-prompt">
		<label for="deck-name-field">Name</label>
		<!-- svelte-ignore a11y_autofocus -- the modal is there to ask for this -->
		<input
			id="deck-name-field"
			bind:value={naming.value}
			autofocus
			maxlength="100"
			autocomplete="off"
			onkeydown={e => {
				if (e.key !== "Enter") return;
				e.preventDefault();
				settleModal(true);
			}}
		/>
		{#if naming.error}
			<p class="name-error">{naming.error}</p>
		{/if}
	</div>
{/snippet}

<!-- where Move to can put the deck: the top of the list, or inside any deck
     of the user's own but itself and what is inside it, as the tree reads;
     a row is chosen anywhere but on its plus -->
{#snippet destinationField()}
	<div class="destinations" role="radiogroup">
		<div class="destination" class:chosen={moving.to === null}>
			{@render expander(false)}
			<button class="choice" role="radio" aria-checked={moving.to === null} onclick={() => moving.to = null}>Top of the list</button>
		</div>
		{#each shownDestinations as row (row.id)}
			{#if row.id === moving.row.id}
				<div class="destination here" style:padding-left="{10 + (row.level + 1) * 26}px">
					{@render expander(false)}
					<span class="choice">{row.name}</span>
				</div>
			{:else}
				<div class="destination" class:chosen={moving.to === row.id} style:padding-left="{10 + (row.level + 1) * 26}px">
					{@render expander(holdsDestinations(row), moving.open.has(row.id), () => toggleDestination(row.id))}
					<button class="choice" role="radio" aria-checked={moving.to === row.id} onclick={() => moving.to = row.id}>{row.name}</button>
				</div>
			{/if}
		{/each}
	</div>
{/snippet}

<StandardLayout>
	<!-- what the page can make, at the right of its title row -->
	{#snippet headerActions()}
		<div class="create-row">
			<button class="std-btn" onclick={createAtTop}>Create deck</button>
		</div>
	{/snippet}
	<table class="decks" class:dragging={drag?.started} class:drop-end={drag?.drop?.zone === "end"}>
		<thead>
			<tr>
				<th>Deck</th>
				<th>New</th>
				<th>Learn</th>
				<th>Due</th>
				<th class="wheel-col"></th>
			</tr>
		</thead>
		<tbody>
			{#each visible as row, i (row.id)}
				{@const line = dropLineAt(i)}
				<tr
					data-row-id={row.id}
					class:drop-inside={zoneOf(row) === "inside"}
					class:drop-line-above={line?.side === "above"}
					class:drop-line-below={line?.side === "below"}
					style:--drop-indent={line ? `${4 + line.level * 26}px` : undefined}
					class:lifted={lifted(row)}
					onmousedown={e => handleRowMouseDown(e, row)}
					oncontextmenu={e => handleRowContextMenu(e, row)}
				>
					<td style:padding-left={row.level ? `${4 + row.level * 26}px` : undefined}>
						{@render expander(row.holdsDecks, expanded.has(row.id), () => toggleExpanded(row.id))}
						<a
							href="my-flashcards/{row.id}/study"
							draggable="false"
							onclick={e => { if (justDragged) e.preventDefault() }}
						>
							{row.name}
						</a>
					</td>
					{@render counts(row)}
					<td class="wheel-cell">
						{#if menuItems(row).length}
							<button
								class="wheel"
								aria-label="Deck options"
								aria-haspopup="menu"
								onmousedown={e => e.stopPropagation()}
								onclick={e => {
									const box = e.currentTarget.getBoundingClientRect();
									openMenu(row, box.left, box.bottom + 2);
								}}
							>
								<Wheel />
							</button>
						{/if}
					</td>
				</tr>
			{:else}
				<tr class="empty-row">
					<td colspan="5">No decks yet. Create one, or take one from the marketplace.</td>
				</tr>
			{/each}
		</tbody>
	</table>

	<!-- the year's study, a square a day, under everything there is to study -->
	<div class="activity">
		<Heatmap days={data.activity.days} forecast={data.activity.forecast} today={data.activity.today} />
	</div>
</StandardLayout>

<style>
	/* fixed column widths, so the counts line up down the tree */
	table {
		padding: 8px;
		border-collapse: collapse;
		margin-top: 12px;
		margin-bottom: 12px;
		table-layout: fixed;
		width: 100%;
	}
	/* the list stands 24px under the page's heading: the page's own padding
	   is 25px */
	table:first-of-type {
		margin-top: -1px;
	}
	th:nth-child(n + 2) {
		width: 65px;
	}
	/* the wheel's column, no wider than the wheel */
	th.wheel-col {
		width: 32px;
	}
	th:nth-child(n + 2),
	td:nth-child(n + 2) {
		text-align: center;
	}
	th {
		text-align: left;
	}
	tbody td:first-child {
		padding-left: 4px;
	}
	/* The plus that opens a row onto what is inside it, and the minus that
	   closes it: above the row-filling link, so it takes its own click. A row
	   that holds nothing keeps the sign's room, unseen, so the names of a
	   level line up. */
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
	/* the sign answers to more than its own strokes: the whole height of the
	   row and some room either side, so a press meant for it does not land
	   on the name and open the deck */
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
	/* The wheel that opens a deck's menu: grey, always there (a phone has no
	   hover to find it by), above the row-filling link so it takes its own
	   click. */
	.wheel {
		position: relative;
		z-index: 1;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 24px;
		height: 24px;
		padding: 0;
		border: none;
		border-radius: 4px;
		background: none;
		color: rgba(0, 0, 0, 0.35);
		cursor: pointer;
	}
	.wheel :global(svg) {
		width: 15px;
		height: 15px;
	}
	.wheel:hover {
		color: black;
		background-color: rgba(0, 0, 0, 0.06);
	}
	.empty-row td {
		padding: 8px 4px;
		color: rgba(0, 0, 0, 0.5);
		cursor: default;
	}
	/* the row-filling link overlay (table a::after) anchors here, making the
	   whole row one click target to match the full-row hover affordance */
	tbody tr {
		position: relative;
	}
	tbody > tr:hover {
		background-color: var(--accent-subtle);
	}
	tbody > tr {
		cursor: pointer;
	}
	td {
		padding: 2px 0;
	}
	/* the row is the affordance (full-row overlay + hover), so the deck name
	   reads as plain text: no link blue, no visited purple, no underline */
	table a {
		color: #404040;
		text-decoration: none;
		font-weight: 500;
	}
	table a::after {
		content: "";
		position: absolute;
		inset: 0;
	}
	/* where's work waiting: due count gets an accent pill, 0 recedes to grey */
	td.due {
		color: rgba(0, 0, 0, 0.45);
	}
	/* anki's deck browser colours, count by count: blue for new, rust for
	   what is being learned, green for the reviews coming round. Nothing
	   waiting is grey — the colour is the call to study */
	.count {
		font-weight: 500;
	}
	.count.new {
		color: #00a;
	}
	.count.learn {
		color: #c35617;
	}
	.count.review {
		color: #070;
	}
	/* an empty count recedes: nothing there to study */
	.count.none {
		color: rgba(0, 0, 0, 0.35);
		font-weight: 400;
	}
	/* section titles, larger than the deck rows they head */
	th:first-child {
		font-size: 1.05rem;
	}
	/* the Create button, at the right of the page's title row: the app's
	   standard button, a size down */
	.create-row {
		display: flex;
		gap: 8px;
	}
	.create-row button {
		padding: 5px 14px;
		font-size: 0.95rem;
		cursor: pointer;
	}
	/* the heatmap keeps its distance from the last list though the lists
	   have drawn closer to each other */
	.activity {
		margin-top: 24px;
	}
	/* the name field in the modal that follows */
	.name-prompt {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.name-prompt label {
		font-size: 0.85rem;
		font-weight: 600;
		color: rgba(0, 0, 0, 0.7);
	}
	.name-prompt input {
		border: 1px solid #a8a8a8;
		border-radius: 4px;
		background-color: white;
		padding: 6px 8px;
		font-size: 1rem;
	}
	.name-prompt input:focus {
		border-color: var(--accent);
		outline: 1px solid var(--accent);
		outline-offset: 0;
	}
	.name-error {
		margin: 0;
		font-size: 0.9rem;
		color: #c62828;
	}
	/* mid-drag the rows stand still under the cursor: no hover tint, and the
	   hand is the grab for the whole page */
	table.dragging tbody > tr:hover {
		background-color: transparent;
	}
	/* the name in the row under the pointer is underlined, with the row's
	   tint; not while a row is being carried */
	tbody > tr:hover a {
		text-decoration: underline;
	}
	table.dragging tbody > tr:hover a {
		text-decoration: none;
	}
	:global(body:has(table.dragging)),
	:global(body:has(table.dragging) *) {
		cursor: grabbing;
	}
	/* where the deck in hand would land: the deck it would go inside, lit,
	   or a line above or below the row it would sit beside — under the last
	   row for the end of the list */
	table.dragging tbody > tr.drop-inside,
	table.dragging tbody > tr.drop-inside:hover {
		background-color: var(--accent-subtle-strong);
	}
	table.dragging tbody > tr.drop-line-above td,
	table.dragging tbody > tr.drop-line-below td,
	table.drop-end tbody > tr:last-child td {
		background-image: linear-gradient(var(--accent), var(--accent));
		background-repeat: no-repeat;
		background-size: 100% 2px;
		background-position: 0 0;
	}
	table.dragging tbody > tr.drop-line-below td,
	table.drop-end tbody > tr:last-child td {
		background-position: 0 100%;
	}
	table.dragging tbody > tr.drop-line-above td:first-child {
		background-position: var(--drop-indent) 0;
	}
	table.dragging tbody > tr.drop-line-below td:first-child {
		background-position: var(--drop-indent) 100%;
	}
	table.drop-end tbody > tr:last-child td:first-child {
		background-position: 4px 100%;
	}
	/* the deck in hand, and everything inside it, steps back where it stood */
	tbody tr.lifted td {
		opacity: 0.45;
	}
	/* the lifted deck rides with the cursor, as a card does in Cards */
	.drag-ghost {
		position: fixed;
		z-index: 20;
		pointer-events: none;
		max-width: 420px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		padding: 3px 10px;
		background-color: white;
		border: 1px solid #ccc;
		box-shadow: rgba(0, 0, 0, 0.2) 0 2px 8px;
		font-size: 0.875rem;
		color: #333;
		opacity: 0.85;
	}
	/* the right-click menu, as in Cards */
	.context-menu {
		position: fixed;
		z-index: 10;
	}
	/* Move to's choices: the tree as it reads, the one chosen lit, the deck
	   moving dimmed where it stands */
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
</style>

