<script>
	import { isFree, formatCents } from "$lib/money.js"

	let { data } = $props();

	const date = value => new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: data.timeZone });
	const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

	let paid = $derived(data.decks.filter(deck => !isFree(deck.price)));
	let totals = $derived({
		sales: paid.reduce((sum, deck) => sum + deck.sales, 0),
		refunds: paid.reduce((sum, deck) => sum + deck.refunds, 0),
		earnedCents: data.decks.reduce((sum, deck) => sum + deck.earnedCents, 0)
	});
</script>

{#if data.sales.length > 0}
	<p class="quiet-line totals">
		{plural(totals.sales, "sale")}{#if totals.refunds > 0}, {totals.refunds} refunded{/if}
		· {formatCents(totals.earnedCents)} earned in all
	</p>
{/if}
<div class="table-box">
	<table>
		<thead>
			<tr>
				<th class="col-date">Date</th>
				<th>Deck</th>
				<th class="col-price num">Price</th>
				<th class="col-share num">Your share</th>
				<th class="col-refunded">Refunded</th>
			</tr>
		</thead>
		<tbody>
			{#each data.sales as sale (sale.id)}
				<tr class="sale">
					<td>{date(sale.createdAt)}</td>
					<td><a class="deck-name" href="/marketplace/{sale.slug}">{sale.deckName}</a></td>
					<td class="num">{formatCents(sale.priceCents)}</td>
					<td class="num">
						{#if sale.shareCents == null}<span class="quiet">being worked out</span>{:else}{formatCents(sale.shareCents)}{/if}
					</td>
					<td>{sale.refunded ? "Refunded" : ""}</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>

<style>
	.quiet-line {
		margin: 0;
		color: rgba(0, 0, 0, 0.75);
	}
	.totals {
		margin-bottom: 14px;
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
	.col-date {
		width: 120px;
	}
	.col-price {
		width: 90px;
	}
	.col-share {
		width: 140px;
	}
	.col-refunded {
		width: 100px;
	}
	tbody tr:nth-child(even) td {
		background-color: #f4f4f4;
	}
	tbody tr:hover td {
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
</style>
