<script>
	import { enhance } from "$app/forms"
	import FormErrors from "$lib/components/FormErrors.svelte"
	import ReviewCounts from "$lib/components/ReviewCounts.svelte"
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

	let menuFor = $state(null);
	const closeMenu = () => { menuFor = null };
	const handleKeyDown = e => {
		if (e.key === "Escape" && menuFor) {
			document.querySelector(`[data-menu-for="${menuFor}"]`)?.focus();
			closeMenu();
			e.preventDefault();
		}
	}
</script>

<svelte:window
	onkeydown={handleKeyDown}
	onmousedown={e => { if (menuFor && !e.target.closest?.(".row-menu")) closeMenu() }}
/>

{#snippet sales(deck)}
	{#if !isFree(deck.price)}
		{deck.sales}{#if deck.refunds > 0}<span class="quiet">{` (${deck.refunds} refunded)`}</span>{/if}
	{/if}
{/snippet}

<FormErrors {form} />
{#if data.decks.length === 0 && data.requests.length === 0}
	<p class="empty">
		You have no decks on the marketplace. To share one, open the deck's Settings in
		<a href="/my-flashcards">My flashcards</a> and choose Request upload to marketplace.
	</p>
{:else}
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
				<th class="col-menu"></th>
			</tr>
		</thead>
		{#each data.decks as deck, i (deck.id)}
			<tbody class:even={i % 2 === 1}>
				<tr class="deck">
					<td><a class="deck-name" href="/marketplace/{deck.slug}">{deck.name}</a></td>
					<td>{status(deck)}</td>
					<td class="num">{formatPrice(deck.price)}</td>
					<td class="num">{@render sales(deck)}</td>
					<td class="num">{isFree(deck.price) ? "" : formatCents(deck.earnedCents)}</td>
					<td class="num">{deck.holders}</td>
					<td><ReviewCounts reviewCount={deck.reviewCount} recommendCount={deck.recommendCount} none="" /></td>
					<td class="row-menu">
						<button
							class="menu-toggle"
							class:open={menuFor === deck.id}
							aria-label="Actions for {deck.name}"
							aria-haspopup="menu"
							aria-expanded={menuFor === deck.id}
							data-menu-for={deck.id}
							onclick={() => menuFor = menuFor === deck.id ? null : deck.id}
						></button>
						{#if menuFor === deck.id}
							<div class="menu" role="menu">
								{#if !deck.takenDownReason}
									<form method="POST" action="?/onSale" use:enhance={() => async ({ update }) => { closeMenu(); await update() }}>
										<input type="hidden" name="deckId" value={deck.id}>
										<input type="hidden" name="on-sale" value={!deck.onSale}>
										<button role="menuitem">{deck.onSale ? "Take off sale" : "Put back on sale"}</button>
									</form>
								{/if}
								<a role="menuitem" href="/author/{deck.id}/changes" onclick={closeMenu}>Request changes</a>
							</div>
						{/if}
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
					<td>{request.name}</td>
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
{/if}

<style>
	.empty {
		margin: 0;
		color: rgba(0, 0, 0, 0.75);
	}
	/* the Cards table's look */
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
	.col-menu {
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
	tfoot td {
		font-weight: 600;
		border-bottom: none;
	}
	/* the row's actions: a menu off the end of the row, as the account menu */
	td.row-menu {
		position: relative;
		overflow: visible;
		padding: 0;
		text-align: center;
	}
	.menu-toggle {
		width: 28px;
		height: 22px;
		padding: 0;
		border: none;
		border-radius: 4px;
		background: none;
		cursor: pointer;
		vertical-align: middle;
	}
	.menu-toggle::before {
		content: "";
		display: block;
		width: 9px;
		height: 9px;
		margin: auto;
		background-color: rgba(0, 0, 0, 0.5);
		clip-path: polygon(0 17%, 100% 17%, 50% 83%);
	}
	.menu-toggle:hover::before,
	.menu-toggle.open::before {
		background-color: black;
	}
	.menu {
		position: absolute;
		top: calc(100% + 2px);
		right: 4px;
		z-index: 30;
		min-width: 170px;
		display: flex;
		flex-direction: column;
		background-color: white;
		border: 1px solid #ccc;
		border-radius: 4px;
		box-shadow: rgba(0, 0, 0, 0.15) 0 2px 8px;
		padding: 4px;
		text-align: left;
	}
	.menu form {
		display: contents;
	}
	.menu a,
	.menu button {
		display: block;
		width: 100%;
		padding: 6px 12px;
		border: none;
		background: none;
		font: inherit;
		font-size: 0.9rem;
		text-align: left;
		white-space: nowrap;
		color: #404040;
		text-decoration: none;
		cursor: pointer;
	}
	.menu a:hover,
	.menu button:hover {
		background-color: #f0f0f0;
	}
</style>
