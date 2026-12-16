<script>
	import { tick } from "svelte"
	import { enhance } from "$app/forms"
	import { formatCents } from "$lib/money.js"
	import { PAYOUT_CURRENCIES } from "$lib/payout-currencies.js"
	import Pager from "$lib/components/Pager.svelte"

	let { payouts, accountEmail, form } = $props();

	const date = value => new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
	let hasDetails = $derived(Boolean(payouts.email && payouts.name && payouts.currency));
	// a year of payouts a page
	const HISTORY_PAGE = 12;
	let historyPage = $state(1);
	let historyPages = $derived(Math.ceil(payouts.payouts.length / HISTORY_PAGE));
	let historyRows = $state();
	let rowHeight = $state(28);
	$effect(() => {
		const measured = historyRows?.querySelector("tr.payout")?.getBoundingClientRect().height;
		if (measured) rowHeight = measured;
	});
	let editing = $state(false);
	let detailsForm = $state();
	let editLink = $state();
	// a refused save keeps the form open until Cancel closes it
	let closedRefusal = $state.raw(null);
	let refusal = $derived(form?.failed === "payout" && closedRefusal !== form ? form.errors[0] : null);
	const edit = async field => {
		editing = true;
		await tick();
		detailsForm?.elements.namedItem(field ?? "payout-email")?.focus();
	};
	const close = async () => {
		editing = false;
		closedRefusal = form;
		await tick();
		editLink?.focus();
	};
	const DETAILS = [
		["Payout email", "email", "payout-email", "Add payout email"],
		["Account holder name", "name", "payout-name", "Add account holder name"],
		["Currency", "currency", "payout-currency", "Choose currency"]
	];
	let showForm = $derived(editing || refusal != null);
	const day = value => new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
	const range = (from, to) => new Date(from).getUTCFullYear() === new Date(to).getUTCFullYear()
		? `${day(from)} - ${date(to)}`
		: `${date(from)} - ${date(to)}`;
	const save = () => async ({ result, update }) => {
		await update({ reset: false });
		if (result.type === "success") await close();
	};
</script>

<section class="payouts">
	<h3 class="table-title">Current balance</h3>
	<div class="table-box">
		<table>
			<thead>
				<tr>
					<th class="col-period">Period</th>
					<th class="col-money num">Sales</th>
					<th class="col-money num">Refunds</th>
					<th class="col-money num">Net</th>
				</tr>
			</thead>
			<tbody>
				<tr class="summary">
					<td>{range(payouts.balanceFrom, payouts.balanceTo)}</td>
					<td class="num">{formatCents(payouts.owedSalesCents)}</td>
					<td class="num" class:negative={payouts.owedRefundsCents > 0}>{formatCents(-payouts.owedRefundsCents)}</td>
					<td class="num" class:negative={payouts.owedCents < 0}>{formatCents(payouts.owedCents)}</td>
				</tr>
			</tbody>
		</table>
	</div>

	<div class="history">
	<div class="history-head">
		<h3 class="table-title">Payout history</h3>
		{#if payouts.payouts.length}
			<a class="export" href="/author/payouts/export" download>Download CSV</a>
		{/if}
	</div>
	<div class="table-box">
		<table>
			<thead>
				<tr>
					<th class="col-date">Paid</th>
					<th class="col-period">Period</th>
					<th class="col-money num">Sales</th>
					<th class="col-money num">Refunds</th>
					<th class="col-money num">Net</th>
				</tr>
			</thead>
			<tbody bind:this={historyRows}>
				{#each payouts.payouts.slice((historyPage - 1) * HISTORY_PAGE, historyPage * HISTORY_PAGE) as payout (payout.id)}
					<tr class="payout">
						<td>{payout.paidAt ? date(payout.paidAt) : "Processing"}</td>
						<td><a class="month" href="/author/sales?from={payout.periodFrom}&to={payout.periodTo}">{range(payout.periodFrom, payout.periodTo)}</a></td>
						<td class="num">{formatCents(payout.salesCents)}</td>
						<td class="num" class:negative={payout.refundsCents > 0}>{formatCents(-payout.refundsCents)}</td>
						<td class="num">{formatCents(payout.amountCents)}</td>
					</tr>
				{:else}
					<tr class="empty"><td colspan="5">No payouts yet</td></tr>
				{/each}
			</tbody>
		</table>
		<!-- a short last page as tall as the others, so the pages stay put -->
		{#if historyPages > 1 && historyPage * HISTORY_PAGE > payouts.payouts.length}
			<div class="filler" style:height="{(historyPage * HISTORY_PAGE - payouts.payouts.length) * rowHeight}px"></div>
		{/if}
	</div>
	<Pager page={historyPage} pageCount={historyPages} onpage={n => historyPage = n} />
	</div>

	<div class="details-row">
		<div class="details">
			<div class="details-head">
				<h3 class="table-title">Payout details</h3>
				{#if !showForm}<button type="button" class="row-link" onclick={() => edit()} bind:this={editLink}>Edit</button>{/if}
			</div>
			{#if showForm}
				<form class="details-box" method="POST" action="?/payoutDetails" use:enhance={save} bind:this={detailsForm}>
					<label>
						Payout email
						<input type="email" name="payout-email" autocomplete="email" value={payouts.email ?? payouts.pendingEmail ?? accountEmail} />
					</label>
					<label>
						Account holder name
						<input name="payout-name" maxlength="100" autocomplete="name" value={payouts.name ?? ""} />
					</label>
					<label>
						Your bank account's currency
						<select name="payout-currency" value={payouts.currency ?? ""}>
							<option value="">Choose</option>
							{#each PAYOUT_CURRENCIES as currency}
								<option value={currency}>{currency}</option>
							{/each}
						</select>
					</label>
					<div class="form-row">
						<button class="btn primary">Save</button>
						<button type="button" class="btn cancel" onclick={close}>Cancel</button>
					</div>
				</form>
			{:else}
				<div class="details-box">
					{#each DETAILS as [label, key, field, add]}
						<div class="field">
							<span class="label">{label}</span>
							{#if payouts[key]}
								<span class="value">{payouts[key]}</span>
							{:else if key === "email" && payouts.pendingEmail}
								<span class="value">{payouts.pendingEmail}<span class="quiet">{" (not confirmed yet)"}</span></span>
							{:else}
								<button type="button" class="row-link add" onclick={() => edit(field)}>{add}</button>
							{/if}
						</div>
					{/each}
				</div>
			{/if}
			{#if payouts.pendingEmail}
				<p class="note pending">Check {accountEmail} for a link to confirm {payouts.pendingEmail}.</p>
			{/if}
			{#if refusal}
				<p class="error">{refusal}</p>
			{/if}
		</div>
		<div class="how-box">
			<h3 class="table-title">How payouts work (change this when you understand flow more)</h3>
			<ul class="how">
				<li>On the 1st of each month we send your share of the previous month's sales to your payout email with Wise.</li>
				<li>Wise emails you a link where you create a free Wise account, if you don't have one, and collect the money into your bank account.</li>
				<li>Under {formatCents(payouts.minimumCents)} waits for the next month. Until you add your payout details, your earnings are kept for you.</li>
				<li>Wise sends USD only to US bank accounts; outside the US, choose your bank account's local currency.</li>
				<li>Currency not listed? Email us and we'll pay you another way.</li>
			</ul>
		</div>
	</div>
</section>

<style>
	.table-title {
		margin: 0 0 4px 4px;
		font-size: 0.95rem;
		font-weight: 600;
		color: rgba(0, 0, 0, 0.8);
	}
	.table-title:not(:first-child) {
		margin-top: 32px;
	}
	.table-box {
		width: fit-content;
		max-width: 100%;
		border: 1px solid #a9a9a9;
		overflow: hidden;
	}
	table {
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
	table > :last-child > tr:last-child > * {
		border-bottom: none;
	}
	.table-box:has(> .filler) table > :last-child > tr:last-child > * {
		border-bottom: 1px solid #d4d4d4;
	}
	.num {
		text-align: right;
	}
	.col-period {
		width: 230px;
	}
	.col-date {
		width: 110px;
	}
	.col-money {
		width: 90px;
	}
	.details-row {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: 48px;
		margin-top: 32px;
	}
	.how-box {
		flex: 1;
		min-width: 300px;
		max-width: 520px;
	}
	tbody tr.payout:nth-child(even) td {
		background-color: #f4f4f4;
	}
	tbody tr.payout:hover td {
		background-color: #ececec;
	}
	.table-box tr.empty td {
		background-color: white;
		text-align: center;
		color: rgba(0, 0, 0, 0.5);
	}
	.negative {
		color: #c62828;
	}
	.month {
		color: inherit;
		text-decoration: none;
	}
	.month:hover {
		text-decoration: underline;
	}
	.how {
		margin: 0;
		padding-left: 20px;
		font-size: 0.875rem;
		line-height: 1.6;
		color: #333;
	}
	.note {
		margin: 8px 0 0 4px;
		font-size: 0.85rem;
		color: rgba(0, 0, 0, 0.6);
	}
	.history {
		width: fit-content;
		max-width: 100%;
		margin-top: 32px;
	}
	/* the title where the others are, the button beside it reaching up */
	.history-head {
		position: relative;
		margin-bottom: 4px;
	}
	.history-head .table-title {
		margin-bottom: 0;
	}
	.history-head .export {
		position: absolute;
		right: 0;
		bottom: 0;
	}
	/* as the Sales tab's */
	.export {
		box-sizing: border-box;
		height: 26px;
		display: inline-flex;
		align-items: center;
		padding: 0 10px;
		border: 1px solid #a9a9a9;
		font-size: 0.85rem;
		color: #333;
		text-decoration: none;
		background-color: #efefef;
	}
	.export:hover {
		background-color: #e2e2e2;
	}
	.export:active {
		background-color: #d6d6d6;
	}
	.row-link {
		padding: 0;
		border: none;
		background: none;
		font: inherit;
		font-size: 0.875rem;
		color: black;
		text-decoration: underline;
		cursor: pointer;
	}
	.row-link:hover {
		text-decoration-thickness: 2px;
	}
	.details-box {
		display: flex;
		flex-direction: column;
		align-items: start;
		gap: 10px;
		width: fit-content;
		padding: 10px 12px;
		border: 1px solid #a9a9a9;
		font-size: 0.875rem;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 3px;
		font-size: 0.8rem;
		color: rgba(0, 0, 0, 0.55);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 3px;
		width: 260px;
	}
	.field .label {
		font-size: 0.8rem;
		color: rgba(0, 0, 0, 0.55);
	}
	.value {
		font-size: 0.95rem;
		color: #222;
		overflow-wrap: anywhere;
	}
	.details {
		width: fit-content;
	}
	.details-head {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
	}
	.details-head .table-title {
		margin-bottom: 2px;
	}
	.details-head .row-link {
		margin-right: 4px;
	}
	.quiet {
		color: rgba(0, 0, 0, 0.5);
	}
	.row-link.add {
		align-self: start;
		font-size: 0.95rem;
	}
	/* square, one height and grey-edged, as the tables and the controls
	   over them */
	input, select, .btn {
		box-sizing: border-box;
		height: 28px;
		border: 1px solid #a9a9a9;
		border-radius: 0;
		font: inherit;
		font-size: 0.875rem;
		color: #222;
		box-shadow: none;
	}
	input, select {
		width: 260px;
		padding: 0 7px;
		background-color: white;
	}
	select {
		width: 90px;
		padding: 0 4px;
	}
	input:focus, select:focus {
		outline: none;
		border-color: var(--accent);
		box-shadow: inset 0 0 0 1px var(--accent);
	}
	.form-row {
		display: flex;
		gap: 8px;
		margin-top: 2px;
	}
	.btn {
		padding: 0 14px;
		color: #333;
		background-color: #efefef;
		cursor: pointer;
	}
	.btn:hover {
		background-color: #e2e2e2;
	}
	.btn:active {
		background-color: #d6d6d6;
	}
	.btn.primary {
		color: white;
		background-color: var(--accent);
		border-color: var(--accent);
	}
	.btn.primary:hover {
		background-color: var(--accent-hover);
		border-color: var(--accent-hover);
	}
	.error {
		margin: 8px 0 0 4px;
		color: #c62828;
	}
</style>
