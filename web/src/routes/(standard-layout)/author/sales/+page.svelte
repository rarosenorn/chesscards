<script>
	import { formatCents } from "$lib/money.js"
	import ChevronLeft from "$lib/icons/ChevronLeft.svelte"
	import ChevronRight from "$lib/icons/ChevronRight.svelte"
	import Totals from "../Totals.svelte"

	let { data } = $props();

	// dated in UTC, as the month is, so every sale shown falls in it
	const date = value => new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
	let kept = $derived(data.sales.filter(sale => !sale.refunded));
</script>

<div class="table-box">
	<nav class="months">
		<a href="?month={data.month.previous}" aria-label="Previous month" data-sveltekit-noscroll><ChevronLeft /></a>
		<span class="month">{data.month.name}</span>
		{#if data.month.next}
			<a href="?month={data.month.next}" aria-label="Next month" data-sveltekit-noscroll><ChevronRight /></a>
		{/if}
	</nav>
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
<Totals
	sales={data.sales.length}
	refunds={data.sales.length - kept.length}
	earned={formatCents(kept.reduce((sum, sale) => sum + (sale.shareCents ?? 0), 0))}
/>

<style>
	/* the box's head: the month shown, between the ways to the one before
	   and after */
	.months {
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 4px 6px;
		background-color: #f3f3f3;
		border-bottom: 1px solid #dcdcdc;
	}
	.month {
		min-width: 9.5em;
		text-align: center;
		font-size: 0.95rem;
		font-weight: 600;
	}
	.months a {
		display: inline-flex;
		padding: 3px;
		border-radius: 4px;
		font-size: 1.15rem;
		color: rgba(0, 0, 0, 0.6);
	}
	.months a:hover {
		color: black;
		background-color: rgba(0, 0, 0, 0.06);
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
