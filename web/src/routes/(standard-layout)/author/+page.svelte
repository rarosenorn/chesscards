<script>
	import { enhance } from "$app/forms"
	import FormErrors from "$lib/components/FormErrors.svelte"
	import ReviewCounts from "$lib/components/ReviewCounts.svelte"
	import Wheel from "$lib/icons/Wheel.svelte"
	import { isFree, formatPrice, formatCents } from "$lib/money.js"

	let { data, form } = $props();

	const listed = parts => parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
	const status = deck => deck.takenDownReason ? "Taken down" : deck.onSale ? "On sale" : "Off sale";
	const notes = deck => [
		...(deck.takenDownReason ? [`Taken down by Chesscards: ${deck.takenDownReason}`] : []),
		...(deck.changes?.status === "pending" ? [`Changes to the ${listed(deck.changes.parts)} are waiting for review.`] : []),
		...(deck.changes?.status === "rejected" ? [`Changes to the ${listed(deck.changes.parts)} were rejected: "${deck.changes.rejectionReason}"`] : [])
	];

	let paid = $derived(data.decks.filter(deck => !isFree(deck.price)));
	let totals = $derived({
		sales: paid.reduce((sum, deck) => sum + deck.sales, 0),
		refunds: paid.reduce((sum, deck) => sum + deck.refunds, 0),
		earnedCents: data.decks.reduce((sum, deck) => sum + deck.earnedCents, 0),
		holders: data.decks.reduce((sum, deck) => sum + deck.holders, 0)
	});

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

{#snippet sales(deck)}
	{#if !isFree(deck.price)}
		{deck.sales}{#if deck.refunds > 0}<span class="quiet">{` (${deck.refunds} refunded)`}</span>{/if}
	{/if}
{/snippet}

<FormErrors {form} />
<div class="table-box">
	<table>
		<thead>
			<tr>
				<th>Deck</th>
				<th class="col-status">Status</th>
				<th class="col-price num">Price</th>
				<th class="col-sales num">Sales</th>
				<th class="col-earned num">Earned</th>
				<th class="col-people num">People</th>
				<th class="col-reviews">Reviews</th>
				<th class="col-wheel"></th>
			</tr>
		</thead>
		{#each data.decks as deck, i (deck.id)}
			<tbody class:even={i % 2 === 1}>
				<tr class="deck" oncontextmenu={e => { e.preventDefault(); openMenu(deck, e.clientX, e.clientY) }}>
					<td>
						<a class="deck-link" href="/marketplace/{deck.slug}">
							<img class="thumb" src="/marketplace/{deck.slug}/thumbnail" alt="" />
							<span class="deck-name">{deck.name}</span>
						</a>
					</td>
					<td>{status(deck)}</td>
					<td class="num">{formatPrice(deck.price)}</td>
					<td class="num">{@render sales(deck)}</td>
					<td class="num">{isFree(deck.price) ? "" : formatCents(deck.earnedCents)}</td>
					<td class="num">{deck.holders}</td>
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
					<tr class="note"><td colspan="8">{note}</td></tr>
				{/each}
			</tbody>
		{/each}
		{#each data.requests as request, i (request.id)}
			<tbody class:even={(data.decks.length + i) % 2 === 1}>
				<tr class="deck request">
					<td>
						<span class="deck-link">
							<span class="thumb"></span>
							<span class="deck-name">{request.name}</span>
						</span>
					</td>
					<td>{request.status === "pending" ? "Upload in review" : "Upload rejected"}</td>
					<td class="num">{formatPrice(request.price)}</td>
					<td></td>
					<td></td>
					<td></td>
					<td></td>
					<td></td>
				</tr>
				{#if request.status === "rejected" && request.rejectionReason}
					<tr class="note"><td colspan="8">Rejected: "{request.rejectionReason}"</td></tr>
				{/if}
			</tbody>
		{/each}
		{#if data.decks.length > 1}
			<tfoot>
				<tr>
					<td>Total</td>
					<td></td>
					<td></td>
					<td class="num">
						{#if paid.length > 0}
							{totals.sales}{#if totals.refunds > 0}<span class="quiet">{` (${totals.refunds} refunded)`}</span>{/if}
						{/if}
					</td>
					<td class="num">{paid.length > 0 ? formatCents(totals.earnedCents) : ""}</td>
					<td class="num">{totals.holders}</td>
					<td></td>
					<td></td>
				</tr>
			</tfoot>
		{/if}
	</table>
</div>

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
	.col-people {
		width: 70px;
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
	/* the deck's thumbnail, small, before its name; an upload in review
	   holds the room for it */
	.deck-link {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
		color: inherit;
		text-decoration: none;
	}
	.thumb {
		flex: none;
		display: block;
		width: 54px;
		aspect-ratio: 3 / 2;
		object-fit: cover;
		border-radius: 3px;
		background-color: #e6e6e6;
	}
	.deck-name {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	a.deck-link:hover .deck-name {
		text-decoration: underline;
	}
	.quiet {
		color: rgba(0, 0, 0, 0.55);
	}
	/* a reason or a wait, said in full under its deck's row */
	tr.note td {
		white-space: normal;
		padding-top: 0;
		padding-left: 72px;
		font-size: 0.8rem;
		color: rgba(0, 0, 0, 0.6);
	}
	tr.deck:has(+ tr.note) td {
		border-bottom: none;
	}
	tfoot td {
		font-weight: 600;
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
