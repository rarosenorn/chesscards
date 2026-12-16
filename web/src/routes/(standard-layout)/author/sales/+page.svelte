<script>
	import { tick, untrack } from "svelte"
	import { goto } from "$app/navigation"
	import { formatCents, AUTHOR_SHARE } from "$lib/money.js"
	import { saleRows } from "$lib/author-sales.js"
	import Pager from "$lib/components/Pager.svelte"

	let { data } = $props();

	// dated in UTC, as the month is, so every sale shown falls in it; the
	// year only where the heading doesn't say it
	let allTime = $derived(data.period.kind === "all");
	const date = value => new Date(value).toLocaleDateString("en-US",
		{ month: "short", day: "numeric", ...(allTime ? { year: "numeric" } : {}), timeZone: "UTC" });
	// a period and a deck to show, the deck kept unless another is given
	const href = (period, deck = data.deck) => `?period=${period}${deck ? `&deck=${deck}` : ""}`;
	// a year and, under it, a month; the one chosen pressed again lets go
	// of it, back to the whole year or all time
	const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
	const monthKey = i => `${data.period.year}-${String(i + 1).padStart(2, "0")}`;
	const rate = sale => sale.taxRate == null ? "-" : `${Number(sale.taxRate.toFixed(2))}%`;
	let rows = $derived(saleRows(data.sales));
	// latest first, or by deck name (latest first within a deck); a second
	// press turns it round
	let sort = $state({ column: "date", descending: true });
	const toggleSort = column => {
		sort = sort.column === column ? { column, descending: !sort.descending } : { column, descending: column === "date" };
	}
	let shown = $derived([...rows].sort((a, b) => {
		const latest = Date.parse(b.at) - Date.parse(a.at);
		if (sort.column === "deck") {
			const byName = a.deckName.localeCompare(b.deckName);
			return (sort.descending ? -byName : byName) || latest;
		}
		return sort.descending ? latest : -latest;
	}));
	// as many rows a page as put the Total near the bottom of the window,
	// back to the first page for another period, deck or order
	let pageSize = $state(25);
	let rowHeight = $state(28);
	let page = $derived.by(() => (data.period.key, data.deck, sort, 1));
	let pageCount = $derived(Math.ceil(shown.length / pageSize));
	let rowsEl = $state();
	let pagerEl = $state();
	let totalEl = $state();
	const BELOW = 40;
	const outerHeight = el => el.getBoundingClientRect().height + parseFloat(getComputedStyle(el).marginTop);
	const fit = () => {
		const measured = rowsEl?.querySelector("tr.sale")?.getBoundingClientRect().height;
		if (!measured) return;
		rowHeight = measured;
		const room = window.innerHeight - BELOW - (rowsEl.getBoundingClientRect().top + window.scrollY) - outerHeight(totalEl);
		const pagerHeight = pagerEl ? outerHeight(pagerEl) : rowHeight + 6;
		const size = Math.max(5, shown.length <= Math.floor(room / rowHeight)
			? Math.floor(room / rowHeight)
			: Math.floor((room - pagerHeight) / rowHeight));
		// the first row shown stays on the page shown
		const first = (page - 1) * pageSize;
		pageSize = size;
		page = Math.floor(first / size) + 1;
	};
	$effect(() => {
		shown.length;
		tick().then(() => untrack(fit));
	});
	// what the rows come to, the ones still without a fee left out of its columns
	const total = key => rows.reduce((sum, row) => sum + (row[key] ?? 0), 0);
</script>

<svelte:window onresize={fit} />

<div class="filters">
	<nav class="periods" aria-label="Year">
		<a href={href("all")} aria-current={allTime ? "true" : undefined} data-sveltekit-noscroll>All time</a>
		{#each data.years as year (year)}
			<a
				href={href(year === data.period.year ? "all" : year)}
				aria-current={year === data.period.year ? "true" : undefined}
				data-sveltekit-noscroll
			>{year}</a>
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
{#if data.period.year}
	<nav class="periods months" aria-label="Month">
		<a href={href(data.period.year)} aria-current={data.period.month == null ? "true" : undefined} data-sveltekit-noscroll>Whole year</a>
		{#each MONTHS as name, i (name)}
			{@const key = monthKey(i)}
			{#if key > data.period.thisMonth}
				<span class="later">{name}</span>
			{:else}
				<a
					href={href(key === data.period.month ? data.period.year : key)}
					aria-current={key === data.period.month ? "true" : undefined}
					data-sveltekit-noscroll
				>{name}</a>
			{/if}
		{/each}
	</nav>
{/if}
<div class="table-box">
	<table class:all-time={allTime}>
		<thead>
			<tr>
				{#each [["date", "Date", "col-date"], ["deck", "Deck", ""]] as [column, label, cls]}
					<th
						class="sortable {cls}"
						aria-sort={sort.column !== column ? "none" : sort.descending ? "descending" : "ascending"}
					>
						<button class="sort-btn" onclick={() => toggleSort(column)}>
							{label}
							{#if sort.column === column}
								<span class="sort-arrow" class:descending={sort.descending}></span>
							{/if}
						</button>
					</th>
				{/each}
				<th class="col-price num">Price</th>
				<th class="col-country">Country</th>
				<th class="col-rate num">VAT %</th>
				<th class="col-vat num">VAT</th>
				<th class="col-fee num">Processing fee</th>
				<th class="col-cut num"><span class="explained" title="{Math.round((1 - AUTHOR_SHARE) * 100)}% of (Price - VAT - Processing fee)">Chesscards share</span></th>
				<th class="col-share num"><span class="explained" title="{AUTHOR_SHARE * 100}% of (Price - VAT - Processing fee)">Author share</span></th>
			</tr>
		</thead>
		<tbody bind:this={rowsEl}>
			{#each shown.slice((page - 1) * pageSize, page * pageSize) as sale (`${sale.kind}-${sale.id}`)}
				<tr class="sale" class:refund={sale.kind === "refund"}>
					<td>{date(sale.at)}</td>
					<td>
						{sale.deckName}{#if sale.kind === "refund"}<span class="quiet">{" (refund)"}</span>{/if}
					</td>
					<td class="num" class:negative={sale.price < 0}>{formatCents(sale.price)}</td>
					<td class="country">{sale.country ?? "-"}</td>
					<td class="num">{rate(sale)}</td>
					<td class="num" class:negative={sale.tax < 0}>{formatCents(sale.tax)}</td>
					<!-- a dash until Stripe gives the fee -->
					{#each [sale.fee, sale.cut, sale.share] as cents}
						<td class="num" class:quiet={cents == null} class:negative={cents < 0}>{cents == null ? "-" : formatCents(cents)}</td>
					{/each}
				</tr>
			{:else}
				<tr class="empty"><td colspan="9">No sales</td></tr>
			{/each}
		</tbody>
	</table>
	<!-- a short last page as tall as the others, so the pages and the Total stay put -->
	{#if pageCount > 1 && page * pageSize > shown.length}
		<div class="filler" style:height="{(page * pageSize - shown.length) * rowHeight}px"></div>
	{/if}
</div>
<Pager {page} {pageCount} onpage={n => page = n} bind:element={pagerEl} />
<!-- the amounts added up, a little under the rows, in their columns -->
<div class="table-box total-box" bind:this={totalEl}>
	<table class:all-time={allTime}>
		<tbody>
			<tr class="total">
				<td class="col-date">Total</td>
				<td>-</td>
				<td class="col-price num" class:negative={total("price") < 0}>{formatCents(total("price"))}</td>
				<td class="col-country country">-</td>
				<td class="col-rate num">-</td>
				<td class="col-vat num" class:negative={total("tax") < 0}>{formatCents(total("tax"))}</td>
				<td class="col-fee num" class:negative={total("fee") < 0}>{formatCents(total("fee"))}</td>
				<td class="col-cut num" class:negative={total("cut") < 0}>{formatCents(total("cut"))}</td>
				<td class="col-share num" class:negative={total("share") < 0}>{formatCents(total("share"))}</td>
			</tr>
		</tbody>
	</table>
</div>
<style>
	.filters {
		display: flex;
		align-items: center;
		gap: 12px;
		margin: 0 0 8px 0;
	}
	.periods {
		display: flex;
		flex-wrap: wrap;
		margin-right: auto;
	}
	.months {
		margin-bottom: 8px;
	}
	.periods a,
	.periods .later,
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
	.periods > * + * {
		margin-left: -1px;
	}
	.periods .later {
		color: rgba(0, 0, 0, 0.35);
		background-color: #f6f6f6;
		cursor: default;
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
	/* how the two shares are worked out, on hover */
	/* the dashed underline drawn: 3px dashes, the pattern stretched a
	   hair so a whole number of them spans the text, edge to edge (a text
	   underline's dashes stop wherever its pattern runs out) */
	.explained {
		cursor: help;
		background-image: linear-gradient(to right, transparent 1px, rgba(0, 0, 0, 0.35) 1px 4px, transparent 4px);
		background-size: 5px 1px;
		background-repeat: round no-repeat;
		background-position: left bottom;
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
	.table-box:has(> .filler) table > :last-child > tr:last-child > * {
		border-bottom: 1px solid #d4d4d4;
	}
	.num {
		text-align: right;
	}
	/* Date and Deck sort: the whole heading cell is the button, the arrow at
	   its right edge (as the Cards tab's) */
	th.sortable {
		padding: 0;
	}
	.sort-btn {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 4px;
		width: 100%;
		padding: 4px 8px;
		border: none;
		background-color: transparent;
		font: inherit;
		color: inherit;
		text-align: left;
		cursor: pointer;
	}
	.sort-btn:hover {
		background-color: #dcdcdc;
	}
	.sort-arrow {
		flex: none;
		width: 9px;
		height: 6px;
		background-color: black;
		clip-path: polygon(50% 0, 100% 100%, 0 100%);
	}
	.sort-arrow.descending {
		clip-path: polygon(0 0, 100% 0, 50% 100%);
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
	.table-box tr.empty td {
		background-color: white;
		text-align: center;
		color: rgba(0, 0, 0, 0.5);
	}
	.col-date {
		width: 70px;
	}
	.all-time .col-date {
		width: 110px;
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
		width: 80px;
	}
	.col-fee {
		width: 115px;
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
	/* money going back, a refund's or a total's: red, and still minus */
	td.negative,
	tr.total td.negative {
		color: #c62828;
	}
</style>
