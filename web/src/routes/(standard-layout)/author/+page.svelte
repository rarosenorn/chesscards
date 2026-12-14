<script>
	import { enhance } from "$app/forms"
	import FormErrors from "$lib/components/FormErrors.svelte"
	import ReviewCounts from "$lib/components/ReviewCounts.svelte"
	import Wheel from "$lib/icons/Wheel.svelte"
	import Totals from "./Totals.svelte"
	import { isFree, formatPrice, formatCents } from "$lib/money.js"

	let { data, form } = $props();

	const listed = parts => parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
	const status = deck => deck.takenDownReason ? "Taken down" : deck.onSale ? "On sale" : "Off sale";
	const notes = deck => [
		...(deck.takenDownReason ? [`Taken down by Chesscards: ${deck.takenDownReason}`] : []),
		...(deck.changes?.status === "pending" ? [`Changes to the ${listed(deck.changes.parts)} are waiting for review.`] : []),
		...(deck.changes?.status === "rejected" ? [`Changes to the ${listed(deck.changes.parts)} were rejected: "${deck.changes.rejectionReason}"`] : [])
	];

	let paidDecks = $derived(data.decks.filter(deck => !isFree(deck.price)));
	let freeDecks = $derived(data.decks.filter(deck => isFree(deck.price)));
	const sum = (decks, key) => decks.reduce((total, deck) => total + deck[key], 0);

	// a deck's menu, as in My flashcards: its wheel opens it under the
	// wheel, a right-click on its row at the pointer
	let menu = $state(null);
	const openMenu = (deck, x, y) => { menu = { deck, x, y } };
	const closeMenu = () => { menu = null };
</script>

<svelte:window
	onmousedown={closeMenu}
	onkeydown={e => { if (e.key === "Escape") closeMenu() }}
/>

{#snippet deckTable(decks, requests, paid)}
	{@const columns = paid ? 7 : 5}
	<div class="table-box">
		<table>
			<thead>
				<tr>
					<th>Deck</th>
					<th class="col-status">Status</th>
					{#if paid}
						<th class="col-price num">Price</th>
						<th class="col-sales num">Sales</th>
						<th class="col-earned num">Earned</th>
					{:else}
						<th class="col-downloads num">Downloads</th>
					{/if}
					<th class="col-reviews">Reviews</th>
					<th class="col-wheel"></th>
				</tr>
			</thead>
			{#each decks as deck, i (deck.id)}
				<tbody class:even={i % 2 === 1}>
					<tr class="deck" oncontextmenu={e => { e.preventDefault(); openMenu(deck, e.clientX, e.clientY) }}>
						<td><a class="deck-name" href="/marketplace/{deck.slug}">{deck.name}</a></td>
						<td>{status(deck)}</td>
						{#if paid}
							<td class="num">{formatPrice(deck.price)}</td>
							<td class="num">
								{deck.sales}{#if deck.refunds > 0}<span class="quiet">{` (${deck.refunds} refunded)`}</span>{/if}
							</td>
							<td class="num">{formatCents(deck.earnedCents)}</td>
						{:else}
							<td class="num">{deck.sales}</td>
						{/if}
						<td><ReviewCounts reviewCount={deck.reviewCount} recommendCount={deck.recommendCount} none="" /></td>
						<td class="wheel-cell">
							<button
								class="wheel"
								aria-label="Deck options"
								aria-haspopup="menu"
								aria-expanded={menu?.deck.id === deck.id}
								onmousedown={e => e.stopPropagation()}
								onclick={e => {
									if (menu?.deck.id === deck.id) return closeMenu();
									const box = e.currentTarget.getBoundingClientRect();
									openMenu(deck, box.left, box.bottom + 2);
								}}
							><Wheel /></button>
						</td>
					</tr>
					{#each notes(deck) as note}
						<tr class="note"><td colspan={columns}>{note}</td></tr>
					{/each}
				</tbody>
			{/each}
			{#each requests as request, i (request.id)}
				<tbody class:even={(decks.length + i) % 2 === 1}>
					<tr class="deck request">
						<td>{request.name}</td>
						<td>{request.status === "pending" ? "Upload in review" : "Upload rejected"}</td>
						{#if paid}
							<td class="num">{formatPrice(request.price)}</td>
							<td></td>
							<td></td>
						{:else}
							<td></td>
						{/if}
						<td></td>
						<td></td>
					</tr>
					{#if request.status === "rejected" && request.rejectionReason}
						<tr class="note"><td colspan={columns}>Rejected: "{request.rejectionReason}"</td></tr>
					{/if}
				</tbody>
			{/each}
		</table>
	</div>
{/snippet}

<FormErrors {form} />
<section>
	<h3>Paid decks</h3>
	{@render deckTable(paidDecks, data.requests.filter(request => !isFree(request.price)), true)}
	<Totals sales={sum(paidDecks, "sales")} refunds={sum(paidDecks, "refunds")} earned={formatCents(sum(paidDecks, "earnedCents"))} />
</section>
<section class="free">
	<h3>Free decks</h3>
	{@render deckTable(freeDecks, data.requests.filter(request => isFree(request.price)), false)}
	<Totals downloads={sum(freeDecks, "sales")} />
</section>

{#if menu}
	<div
		class="context-menu"
		role="menu"
		tabindex="-1"
		style="left: {menu.x}px; top: {menu.y}px"
		onmousedown={e => e.stopPropagation()}
	>
		{#if !menu.deck.takenDownReason}
			<form method="POST" action="?/onSale" use:enhance={() => async ({ update }) => { closeMenu(); await update() }}>
				<input type="hidden" name="deckId" value={menu.deck.id}>
				<input type="hidden" name="on-sale" value={!menu.deck.onSale}>
				<button role="menuitem">{menu.deck.onSale ? "Take off sale" : "Put back on sale"}</button>
			</form>
		{/if}
		<a role="menuitem" href="/author/{menu.deck.id}/changes" onclick={closeMenu}>Request changes</a>
	</div>
{/if}

<style>
	h3 {
		margin: 0 0 8px 0;
		font-size: 1.05rem;
	}
	section.free {
		margin-top: 32px;
	}
	/* the Cards table's look, in a box */
	.table-box {
		border: 1px solid #dcdcdc;
		border-radius: 4px;
		overflow: hidden;
	}
	table {
		table-layout: fixed;
		width: 100%;
		border-collapse: collapse;
		font-variant-numeric: tabular-nums;
	}
	th {
		text-align: left;
		font-weight: 600;
		font-size: 0.8rem;
		color: rgba(0, 0, 0, 0.6);
		padding: 4px 8px;
		border-bottom: 1px solid #dcdcdc;
		border-right: 1px solid #e5e5e5;
	}
	td {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		padding: 3px 8px;
		font-size: 0.875rem;
		color: #333;
		border-right: 1px solid #ececec;
		border-bottom: 1px solid #ececec;
	}
	th:last-child,
	td:last-child {
		border-right: none;
	}
	/* the box draws the bottom edge */
	table > :last-child > tr:last-child > * {
		border-bottom: none;
	}
	.num {
		text-align: right;
	}
	.col-status {
		width: 130px;
	}
	.col-price {
		width: 80px;
	}
	.col-sales {
		width: 130px;
	}
	.col-earned {
		width: 95px;
	}
	.col-downloads {
		width: 100px;
	}
	.col-reviews {
		width: 95px;
	}
	.col-wheel {
		width: 36px;
	}
	tbody.even td {
		background-color: #f4f4f4;
	}
	tbody:hover td {
		background-color: #ececec;
	}
	.deck-name {
		color: inherit;
		text-decoration: none;
	}
	.deck-name:hover {
		text-decoration: underline;
	}
	.quiet {
		color: rgba(0, 0, 0, 0.55);
	}
	/* a reason or a wait, said in full under its deck's row */
	tr.note td {
		white-space: normal;
		padding-top: 0;
		padding-left: 20px;
		font-size: 0.8rem;
		color: rgba(0, 0, 0, 0.6);
	}
	tr.deck:has(+ tr.note) td {
		border-bottom: none;
	}
	/* the wheel that opens a deck's menu, as in My flashcards */
	td.wheel-cell {
		padding: 0;
		text-align: center;
	}
	.wheel {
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
		vertical-align: middle;
	}
	.wheel :global(svg) {
		width: 15px;
		height: 15px;
	}
	.wheel:hover {
		color: black;
		background-color: rgba(0, 0, 0, 0.06);
	}
	.context-menu {
		position: fixed;
		z-index: 10;
		background-color: white;
		border: 1px solid #ccc;
		border-radius: 4px;
		box-shadow: rgba(0, 0, 0, 0.15) 0 2px 8px;
		padding: 4px;
	}
	.context-menu form {
		display: contents;
	}
	.context-menu button,
	.context-menu a {
		display: block;
		width: 100%;
		text-align: left;
		padding: 4px 12px;
		border: none;
		background: none;
		font: inherit;
		color: inherit;
		text-decoration: none;
		white-space: nowrap;
		cursor: pointer;
	}
	.context-menu button:hover,
	.context-menu a:hover {
		background-color: #f0f0f0;
	}
</style>
