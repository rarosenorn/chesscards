<script>
	import { goto } from "$app/navigation"
	import { formatCents, AUTHOR_SHARE } from "$lib/money.js"
	import { saleRows } from "$lib/author-sales.js"
	import ChevronLeft from "$lib/icons/ChevronLeft.svelte"
	import ChevronRight from "$lib/icons/ChevronRight.svelte"
	import Totals from "./Totals.svelte"

	let { data } = $props();

	// dated in UTC, as the month is, so every sale shown falls in it; the
	// year only where the heading doesn't say it
	let allTime = $derived(data.period.kind === "all");
	const date = value => new Date(value).toLocaleDateString("en-US",
		{ month: "short", day: "numeric", ...(allTime ? { year: "numeric" } : {}), timeZone: "UTC" });
	// a period and a deck to show, the deck kept unless another is given
	const href = (period, deck = data.deck) => `?period=${period}${deck ? `&deck=${deck}` : ""}`;
	const PERIODS = [["month", "Month"], ["year", "Year"], ["all", "All time"]];
	const rate = sale => sale.taxRate == null ? "-" : `${Number(sale.taxRate.toFixed(2))}%`;
	let rows = $derived(saleRows(data.sales));
	let sales = $derived(rows.filter(row => row.kind === "sale"));
	let refunds = $derived(rows.filter(row => row.kind === "refund"));
	// what the rows come to, the ones still without a fee left out of its columns
	const total = key => rows.reduce((sum, row) => sum + (row[key] ?? 0), 0);
</script>

<div class="filters">
	<nav class="months">
		{#if data.period.previous}
			<a href={href(data.period.previous)} aria-label="Previous {data.period.kind}" data-sveltekit-noscroll><ChevronLeft /></a>
		{/if}
		<h3 class="month">{data.period.name}</h3>
		{#if data.period.next}
			<a href={href(data.period.next)} aria-label="Next {data.period.kind}" data-sveltekit-noscroll><ChevronRight /></a>
		{/if}
	</nav>
	<nav class="periods" aria-label="Period">
		{#each PERIODS as [kind, label]}
			<a
				href={href(kind === "all" ? "all" : data.period[kind])}
				aria-current={data.period.kind === kind ? "true" : undefined}
				data-sveltekit-noscroll
			>{label}</a>
		{/each}
	</nav>
	<select
		class="deck-filter"
		aria-label="Deck"
		value={data.deck ?? ""}
		onchange={e => goto(href(data.period.key, e.currentTarget.value || null), { noScroll: true, keepFocus: true })}
	>
		<option value="">All decks</option>
		{#each data.paidDecks as deck (deck.id)}
			<option value={deck.id}>{deck.name}</option>
		{/each}
	</select>
	<a class="export" href="/author/sales/export{href(data.period.key)}" download>Download CSV</a>
</div>
<div class="table-box">
	<table class:all-time={allTime}>
		<thead>
			<tr>
				<th class="col-date">Date</th>
				<th>Deck</th>
				<th class="col-price num">Price</th>
				<th class="col-country">Country</th>
				<th class="col-rate num">VAT %</th>
				<th class="col-vat num">VAT</th>
				<th class="col-fee num">Fee</th>
				<th class="col-cut num">Chesscards share</th>
				<th class="col-share num"><span class="explained" title="{AUTHOR_SHARE * 100}% of (Price − VAT − Fee)">Author share</span></th>
			</tr>
		</thead>
		<tbody>
			{#each rows as sale (`${sale.kind}-${sale.id}`)}
				<tr class="sale" class:refund={sale.kind === "refund"}>
					<td>{date(sale.at)}</td>
					<td>
						{sale.deckName}{#if sale.kind === "refund"}<span class="quiet">{" (refund)"}</span>{/if}
					</td>
					<td class="num">{formatCents(sale.price)}</td>
					<td class="country">{sale.country ?? "-"}</td>
					<td class="num">{rate(sale)}</td>
					<td class="num">{formatCents(sale.tax)}</td>
					<!-- a dash until Stripe gives the fee -->
					{#each [sale.fee, sale.cut, sale.share] as cents}
						<td class="num" class:quiet={cents == null}>{cents == null ? "-" : formatCents(cents)}</td>
					{/each}
				</tr>
			{:else}
				<tr class="empty"><td colspan="9">No sales</td></tr>
			{/each}
		</tbody>
	</table>
</div>
<!-- the amounts added up, a little under the rows, in their columns -->
<div class="table-box total-box">
	<table class:all-time={allTime}>
		<tbody>
			<tr class="total">
				<td class="col-date">Total</td>
				<td>-</td>
				<td class="col-price num">{formatCents(total("price"))}</td>
				<td class="col-country country">-</td>
				<td class="col-rate num">-</td>
				<td class="col-vat num">{formatCents(total("tax"))}</td>
				<td class="col-fee num">{formatCents(total("fee"))}</td>
				<td class="col-cut num">{formatCents(total("cut"))}</td>
				<td class="col-share num earned">{formatCents(total("share"))}</td>
			</tr>
		</tbody>
	</table>
</div>
<Totals sales={sales.length} refundsMade={refunds.length} />

<style>
	/* over the table: the period shown, between the ways to the one before
	   and after, then at the right which kind of period and which deck */
	.filters {
		display: flex;
		align-items: center;
		gap: 12px;
		margin: 0 0 8px 0;
	}
	.months {
		display: flex;
		align-items: center;
		gap: 4px;
		margin-right: auto;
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
	/* month, year or all time: one choice in a row of three */
	.periods {
		display: flex;
	}
	/* the controls over the table: square, grey-faced and one height, as
	   the table's heading */
	.periods a,
	.export,
	.deck-filter {
		box-sizing: border-box;
		height: 26px;
		display: inline-flex;
		align-items: center;
		padding: 0 10px;
		border: 1px solid #a9a9a9;
		border-radius: 0;
		font: inherit;
		font-size: 0.85rem;
		color: #333;
		text-decoration: none;
		background-color: #efefef;
		box-shadow: none;
		transform: none;
	}
	.periods a + a {
		margin-left: -1px;
	}
	.periods a:hover,
	.export:hover {
		background-color: #e2e2e2;
	}
	.periods a:active,
	.export:active {
		background-color: #d6d6d6;
	}
	.periods a[aria-current] {
		position: relative;
		color: var(--accent-text);
		background-color: var(--accent);
		border-color: var(--accent);
	}
	/* how the author's share is worked out, on hover */
	.explained {
		text-decoration: underline dashed rgba(0, 0, 0, 0.35);
		text-underline-offset: 3px;
		cursor: help;
	}
	.deck-filter {
		max-width: 260px;
		padding: 0 4px;
		background-color: white;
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
	/* the amounts added up, grey as the heading is */
	.total-box {
		margin-top: 6px;
	}
	tr.total td {
		font-weight: 600;
		color: black;
		background-color: #e6e6e6;
		border-right-color: #c4c4c4;
	}
	tr.total .earned {
		color: #5a8a2a;
	}
	.table-box tr.empty td {
		background-color: white;
		text-align: center;
		color: rgba(0, 0, 0, 0.5);
	}
	.col-date {
		width: 70px;
	}
	.all-time .col-date {
		width: 100px;
	}
	/* just wide enough for its heading; it holds two letters */
	.col-country {
		width: 63px;
	}
	.col-country,
	.country {
		padding-left: 6px;
		padding-right: 6px;
	}
	.col-cut {
		width: 130px;
	}
	.col-price {
		width: 85px;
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
	.col-share {
		width: 105px;
	}
	tbody tr:nth-child(even) td {
		background-color: #f4f4f4;
	}
	tbody tr:hover td {
		background-color: #ececec;
	}
	.quiet {
		color: rgba(0, 0, 0, 0.55);
	}
</style>
