<script>
	import { enhance } from "$app/forms"
	import FormErrors from "$lib/components/FormErrors.svelte"
	import ReviewCounts from "$lib/components/ReviewCounts.svelte"
	import Totals from "./Totals.svelte"
	import { isFree, formatPrice, formatCents } from "$lib/money.js"

	let { data, form } = $props();

	const listed = parts => parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
	const notes = deck => [
		...(deck.takenDownReason ? [`Taken down by Chesscards: ${deck.takenDownReason}`] : []),
		...(deck.changes?.status === "pending" ? [`Changes to the ${listed(deck.changes.parts)} are waiting for review.`] : []),
		...(deck.changes?.status === "rejected" ? [`Changes to the ${listed(deck.changes.parts)} were rejected: "${deck.changes.rejectionReason}"`] : [])
	];

	let paidDecks = $derived(data.decks.filter(deck => !isFree(deck.price)));
	let freeDecks = $derived(data.decks.filter(deck => isFree(deck.price)));
	const sum = (decks, key) => decks.reduce((total, deck) => total + deck[key], 0);
</script>

{#snippet deckTable(title, decks, requests, paid)}
	{@const columns = paid ? 6 : 4}
	<h3 class="table-title">{title}<span class="count">{decks.length + requests.length}</span></h3>
	<div class="table-box">
		<table>
			<thead>
				<tr>
					<th>Deck</th>
					{#if paid}
						<th class="col-price num">Price</th>
						<th class="col-sales num">Sales</th>
						<th class="col-earned num">Earned</th>
					{:else}
						<th class="col-downloads num">Downloads</th>
					{/if}
					<th class="col-reviews">Reviews</th>
					<th class="col-sale"></th>
				</tr>
			</thead>
			{#each decks as deck, i (deck.id)}
				<tbody class:even={i % 2 === 1}>
					<tr class="deck">
						<td><a class="deck-name" href="/marketplace/{deck.slug}">{deck.name}</a></td>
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
						<td class="sale-cell">
							{#if deck.takenDownReason}
								Taken down
							{:else}
								<form method="POST" action="?/onSale" use:enhance>
									<input type="hidden" name="deckId" value={deck.id}>
									<input type="hidden" name="on-sale" value={!deck.onSale}>
									<button class="std-btn row-btn">{deck.onSale ? "Unpublish" : "Publish"}</button>
								</form>
							{/if}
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
						{#if paid}
							<td class="num">{formatPrice(request.price)}</td>
							<td></td>
							<td></td>
						{:else}
							<td></td>
						{/if}
						<td></td>
						<td class="sale-cell">{request.status === "pending" ? "Upload in review" : "Upload rejected"}</td>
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
	{@render deckTable("Paid decks", paidDecks, data.requests.filter(request => !isFree(request.price)), true)}
	<Totals sales={sum(paidDecks, "sales")} refunds={sum(paidDecks, "refunds")} earned={formatCents(sum(paidDecks, "earnedCents"))} />
</section>
<section class="free">
	{@render deckTable("Free decks", freeDecks, data.requests.filter(request => isFree(request.price)), false)}
	<Totals downloads={sum(freeDecks, "sales")} />
</section>

<style>
	section.free {
		margin-top: 32px;
	}
	/* the table's title over its box, with how many rows it holds */
	.table-title {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0 0 10px 2px;
		font-size: 1.1rem;
		font-weight: 600;
	}
	.count {
		padding: 1px 8px;
		border-radius: 10px;
		background-color: #ececec;
		font-size: 0.8rem;
		font-weight: 600;
		color: rgba(0, 0, 0, 0.6);
		font-variant-numeric: tabular-nums;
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
	.col-sale {
		width: 150px;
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
	/* publish and unpublish, a small button the row's height */
	.sale-cell {
		padding-top: 2px;
		padding-bottom: 2px;
		color: rgba(0, 0, 0, 0.6);
	}
	.row-btn {
		padding: 1px 10px;
		font-size: 0.8rem;
		color: #333;
	}
</style>
