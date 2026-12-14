<script>
	import { formatCents } from "$lib/money.js"
	import ChevronLeft from "$lib/icons/ChevronLeft.svelte"
	import ChevronRight from "$lib/icons/ChevronRight.svelte"
	import Totals from "../Totals.svelte"

	let { data } = $props();

	// dated in UTC, as the month is, so every sale shown falls in it
	const date = value => new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
	const rate = sale => sale.taxRate == null ? "—" : `${Number(sale.taxRate.toFixed(2))}%`;
	// a refund takes back the price, the VAT and the share; Stripe keeps its fee
	let rows = $derived(data.sales.map(sale => {
		const sign = sale.kind === "refund" ? -1 : 1;
		const fee = sale.kind === "refund" ? 0 : sale.feeCents;
		const known = sale.shareCents != null && fee != null;
		return {
			...sale,
			price: sign * sale.priceCents,
			tax: sign * (sale.taxCents ?? 0),
			fee,
			share: known ? sign * sale.shareCents : null,
			cut: known ? sign * (sale.priceCents - (sale.taxCents ?? 0) - sale.shareCents) - fee : null,
			pending: !known && !sale.refunded
		};
	}));
	let sales = $derived(rows.filter(row => row.kind === "sale"));
	let refunds = $derived(rows.filter(row => row.kind === "refund"));
</script>

<nav class="months">
	<a href="?month={data.month.previous}" aria-label="Previous month" data-sveltekit-noscroll><ChevronLeft /></a>
	<h3 class="month">{data.month.name}</h3>
	{#if data.month.next}
		<a href="?month={data.month.next}" aria-label="Next month" data-sveltekit-noscroll><ChevronRight /></a>
	{/if}
</nav>
<div class="table-box">
	<table>
		<thead>
			<tr>
				<th class="col-date">Date</th>
				<th>Deck</th>
				<th class="col-price num">Price</th>
				<th class="col-country">Country</th>
				<th class="col-rate num">VAT %</th>
				<th class="col-vat num">VAT</th>
				<th class="col-fee num">Fee</th>
				<th class="col-money num">Chesscards</th>
				<th class="col-money num">Your share</th>
			</tr>
		</thead>
		<tbody>
			{#each rows as sale (`${sale.kind}-${sale.id}`)}
				<tr class="sale" class:refund={sale.kind === "refund"}>
					<td>{date(sale.at)}</td>
					<td>
						<a class="deck-name" href="/marketplace/{sale.slug}">{sale.deckName}</a>{#if sale.kind === "refund"}<span class="quiet">{" (refund)"}</span>{/if}
					</td>
					<td class="num">{formatCents(sale.price)}</td>
					<td>{sale.country ?? "—"}</td>
					<td class="num">{rate(sale)}</td>
					<td class="num">{formatCents(sale.tax)}</td>
					{#if sale.share == null}
						<td class="num quiet" colspan="3">{sale.pending ? "being worked out" : "—"}</td>
					{:else}
						<td class="num">{formatCents(sale.fee)}</td>
						<td class="num">{formatCents(sale.cut)}</td>
						<td class="num">{formatCents(sale.share)}</td>
					{/if}
				</tr>
			{:else}
				<tr class="empty"><td colspan="9">No sales</td></tr>
			{/each}
		</tbody>
	</table>
</div>
<Totals
	sales={sales.length}
	refundsMade={refunds.length}
	earned={formatCents(rows.reduce((sum, row) => sum + (row.share ?? 0), 0))}
/>

<style>
	/* the month shown, over the table as the Decks tab's titles are, between
	   the ways to the one before and after */
	.months {
		display: flex;
		align-items: center;
		gap: 4px;
		margin: 0 0 8px 0;
	}
	.month {
		min-width: 9em;
		margin: 0;
		text-align: center;
		font-size: 0.95rem;
		font-weight: 600;
		color: rgba(0, 0, 0, 0.8);
	}
	.months a {
		display: inline-flex;
		padding: 3px;
		border-radius: 4px;
		font-size: 1.2rem;
		color: rgba(0, 0, 0, 0.6);
	}
	.months a:hover {
		color: black;
		background-color: rgba(0, 0, 0, 0.06);
	}
	.table-box {
		border: 1px solid #a9a9a9;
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
		color: black;
		padding: 4px 8px;
		background-color: #e6e6e6;
		border-bottom: 1px solid #a9a9a9;
		border-right: 1px solid #c4c4c4;
	}
	td {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		padding: 3px 8px;
		font-size: 0.875rem;
		color: #333;
		border-right: 1px solid #d4d4d4;
		border-bottom: 1px solid #d4d4d4;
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
	.table-box tr.empty td {
		background-color: white;
		text-align: center;
		color: rgba(0, 0, 0, 0.5);
	}
	.col-date {
		width: 70px;
	}
	.col-country {
		width: 70px;
	}
	.col-price {
		width: 75px;
	}
	.col-rate {
		width: 65px;
	}
	.col-vat {
		width: 70px;
	}
	.col-fee {
		width: 65px;
	}
	.col-money {
		width: 95px;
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
