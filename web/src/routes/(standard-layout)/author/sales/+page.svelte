<script>
	import { tick, untrack, onMount } from "svelte"
	import { goto } from "$app/navigation"
	import { formatCents, AUTHOR_SHARE } from "$lib/money.js"
	import { saleRows, rangeQuery } from "$lib/author-sales.js"
	import DateRangePicker from "$lib/components/DateRangePicker.svelte"
	import Pager from "$lib/components/Pager.svelte"

	let { data } = $props();

	const date = value => new Date(value).toISOString().slice(0, 10);
	let none = $derived(!data.paidDecks.length);
	const href = (range, deck = data.deck) => `?${range}${deck ? `&deck=${deck}` : ""}`;
	const rate = sale => sale.taxRate == null ? "-" : `${Number(sale.taxRate.toFixed(2))}%`;
	let rows = $derived(saleRows(data.sales));
	// latest first, or by type or deck name (latest first within each); a
	// second press turns it round
	const type = sale => sale.kind === "refund" ? "Refund" : "Sale";
	const SORTS = { type, deck: sale => sale.deckName };
	let sort = $state({ column: "date", descending: true });
	const toggleSort = column => {
		sort = sort.column === column ? { column, descending: !sort.descending } : { column, descending: column === "date" };
	}
	let shown = $derived([...rows].sort((a, b) => {
		const latest = Date.parse(b.at) - Date.parse(a.at);
		if (SORTS[sort.column]) {
			const by = SORTS[sort.column](a).localeCompare(SORTS[sort.column](b));
			return (sort.descending ? -by : by) || latest;
		}
		return sort.descending ? latest : -latest;
	}));
	// as many rows a page as put the Total near the bottom of the window,
	// back to the first page for another period, deck or order
	let pageSize = $state(25);
	let rowHeight = $state(28);
	let page = $derived.by(() => (data.range.key, data.deck, sort, 1));
	let pageCount = $derived(Math.ceil(shown.length / pageSize));
	let rowsEl = $state();
	let pagerEl = $state();
	let totalEl = $state();
	const GREY = 5, PADDING = 25, AROUND_PAGES = 12;
	const outerHeight = el => el.getBoundingClientRect().height + parseFloat(getComputedStyle(el).marginTop);
	const fit = () => {
		const measured = rowsEl?.querySelector("tr.sale")?.getBoundingClientRect().height;
		if (!measured) return;
		rowHeight = measured;
		const room = window.innerHeight - GREY - (rowsEl.getBoundingClientRect().top + window.scrollY) - outerHeight(totalEl);
		const pagerHeight = pagerEl ? outerHeight(pagerEl) : rowHeight + AROUND_PAGES;
		const size = Math.max(5, shown.length <= Math.floor((room - PADDING) / rowHeight)
			? Math.floor((room - PADDING) / rowHeight)
			: Math.floor((room - pagerHeight - AROUND_PAGES) / rowHeight));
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
	// a money column widened to its total when the total is wider, the room taken from Deck
	let totalWidths = $state("");
	const measureTotals = () => {
		totalWidths = [...(totalEl?.querySelectorAll("td[data-sum]") ?? [])].map(cell => {
			const style = getComputedStyle(cell);
			const width = cell.firstElementChild.getBoundingClientRect().width;
			return `--${cell.dataset.sum}: ${Math.ceil(width + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + 1)}px`;
		}).join("; ");
	};
	$effect(() => {
		rows;
		tick().then(() => untrack(measureTotals));
	});
	onMount(() => {
		document.fonts?.ready.then(measureTotals);
	});
</script>

<svelte:window onresize={fit} />

<div class="filters">
	<div class="pair">
		<DateRangePicker
			disabled={none}
			range={data.range}
			earliest={data.since}
			onpick={range => goto(href(range), { noScroll: true, keepFocus: true })}
		/>
		<select
			class="deck-filter"
			aria-label="Deck"
			disabled={none}
			value={data.deck ?? ""}
			onchange={e => goto(href(rangeQuery(data.range), e.currentTarget.value || null), { noScroll: true, keepFocus: true })}
		>
			<option value="">All decks</option>
			{#each data.paidDecks as deck (deck.id)}
				<option value={deck.id}>{deck.name}</option>
			{/each}
		</select>
	</div>
	{#if none}
		<span class="export off" aria-disabled="true">Download CSV</span>
	{:else}
		<a class="export" href="/author/sales/export{href(rangeQuery(data.range))}" download>Download CSV</a>
	{/if}
</div>
<div class="table-box">
	<table style={totalWidths}>
		<thead>
			<tr>
				{#each [["date", "Date", "col-date"], ["type", "Type", "col-type"], ["deck", "Deck", ""]] as [column, label, cls]}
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
					<td>{type(sale)}</td>
					<td>{sale.deckName}</td>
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
				<tr class="empty"><td colspan="10">No sales</td></tr>
			{/each}
		</tbody>
	</table>
	<!-- a short last page as tall as the others, so the pages and the Total stay put -->
	{#if pageCount > 1 && page * pageSize > shown.length}
		<div class="filler" style:height="{(page * pageSize - shown.length) * rowHeight}px"></div>
	{/if}
</div>
<!-- the amounts added up, a little under the rows, in their columns -->
<div class="table-box total-box" bind:this={totalEl}>
	<table style={totalWidths}>
		<colgroup>
			{#each ["col-date", "col-type", "", "col-price", "col-country", "col-rate", "col-vat", "col-fee", "col-cut", "col-share"] as width, i (i)}
				<col class={width}>
			{/each}
		</colgroup>
		<tbody>
			<tr class="total">
				<td>Total</td>
				<td>-</td>
				<td>-</td>
				<td class="num" data-sum="price" class:negative={total("price") < 0}><span class="sum">{formatCents(total("price"))}</span></td>
				<td class="country">-</td>
				<td class="num">-</td>
				<td class="num" data-sum="vat" class:negative={total("tax") < 0}><span class="sum">{formatCents(total("tax"))}</span></td>
				<td class="num" data-sum="fee" class:negative={total("fee") < 0}><span class="sum">{formatCents(total("fee"))}</span></td>
				<td class="num" data-sum="cut" class:negative={total("cut") < 0}><span class="sum">{formatCents(total("cut"))}</span></td>
				<td class="num" data-sum="share" class:negative={total("share") < 0}><span class="sum">{formatCents(total("share"))}</span></td>
			</tr>
		</tbody>
	</table>
</div>
{#if pageCount > 1}
	<div class="pages-below">
		<Pager {page} {pageCount} onpage={n => page = n} bind:element={pagerEl} />
	</div>
{/if}
<style>
	/* the page numbers halfway between the Total and the panel's edge */
	.pages-below {
		margin-bottom: -13px;
	}
	.pages-below :global(.pager) {
		margin-top: 12px;
	}
	.filters {
		display: flex;
		align-items: center;
		gap: 12px;
		margin: 0 0 8px 0;
	}
	/* the deck filter as wide as the dates beside it, whatever its decks' names */
	.pair {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 12px;
	}
	.deck-filter {
		width: 100%;
		contain: inline-size;
	}
	.export {
		margin-left: auto;
	}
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
	a.export:hover {
		background-color: #e2e2e2;
	}
	a.export:active {
		background-color: #d6d6d6;
	}
	.export.off,
	.deck-filter:disabled {
		color: rgba(0, 0, 0, 0.35);
		background-color: #f6f6f6;
		cursor: default;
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
	.filler {
		border-top: 1px solid #d4d4d4;
	}
	.num {
		text-align: right;
	}
	/* Date and Deck sort: the whole heading cell is the button, the arrow at
	   its right edge (as the Browse tab's) */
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
	/* whole, so it can be measured */
	.sum {
		display: inline-block;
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
		width: 112px;
	}
	.col-type {
		width: 66px;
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
		width: max(130px, var(--cut, 0px));
	}
	.col-price {
		width: max(85px, var(--price, 0px));
	}
	.col-rate {
		width: 60px;
	}
	.col-vat {
		width: max(80px, var(--vat, 0px));
	}
	.col-fee {
		width: max(115px, var(--fee, 0px));
	}
	.col-share {
		width: max(105px, var(--share, 0px));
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
