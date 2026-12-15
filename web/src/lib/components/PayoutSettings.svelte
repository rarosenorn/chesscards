<script>
	import { enhance } from "$app/forms"
	import { formatCents } from "$lib/money.js"
	import { PAYOUT_CURRENCIES } from "$lib/payout-currencies.js"

	let { payouts, accountEmail, form } = $props();

	const date = value => new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
	let hasMethod = $derived(Boolean(payouts.email && payouts.name && payouts.currency));
	let editing = $state(false);
	let showForm = $derived(editing || !hasMethod || form?.failed === "payout");
	let last = $derived(payouts.payouts[0]);
	let nextNote = $derived(
		!hasMethod ? "add a payout method"
		: payouts.owedCents <= 0 ? "nothing due"
		: payouts.owedCents < payouts.minimumCents ? `under ${formatCents(payouts.minimumCents)}, waits a month`
		: `about ${formatCents(payouts.owedCents)}`
	);
	let totalPaid = $derived(payouts.payouts.filter(payout => payout.paidAt).reduce((sum, payout) => sum + payout.amountCents, 0));
	const save = () => async ({ result, update }) => {
		await update({ reset: false });
		if (result.type === "success") editing = false;
	};
</script>

<section class="payouts">
	<h3 class="table-title">Earnings</h3>
	<div class="table-box">
		<table>
			<thead>
				<tr>
					<th>Balance</th>
					<th>Next payout</th>
					<th>Last payout</th>
				</tr>
			</thead>
			<tbody>
				<tr class="summary">
					<td><span class:earned={payouts.owedCents > 0}>{formatCents(payouts.owedCents)}</span></td>
					<td>{date(payouts.nextPayoutAt)}<span class="quiet">{` (${nextNote})`}</span></td>
					<td>
						{#if last}
							{formatCents(last.amountCents)}<span class="quiet">{last.paidAt ? ` (paid ${date(last.paidAt)})` : " (being paid)"}</span>
						{:else}
							<span class="quiet">None yet</span>
						{/if}
					</td>
				</tr>
			</tbody>
		</table>
	</div>
	<p class="note">Paid on the 1st by Wise, for the months before. Under {formatCents(payouts.minimumCents)} waits for the next month.</p>

	<h3 class="table-title">Payout history</h3>
	<div class="table-box">
		<table>
			<thead>
				<tr>
					<th class="col-date">Paid</th>
					<th>Through</th>
					<th class="col-money num">Sales</th>
					<th class="col-money num">Refunds</th>
					<th class="col-money num">Amount</th>
					<th class="col-status">Status</th>
				</tr>
			</thead>
			<tbody>
				{#each payouts.payouts as payout (payout.id)}
					<tr class="payout">
						<td>{payout.paidAt ? date(payout.paidAt) : "—"}</td>
						<td><a class="month" href="/author/sales?month={payout.monthKey}">{payout.month}</a></td>
						<td class="num">{formatCents(payout.salesCents)}</td>
						<td class="num">{formatCents(-payout.refundsCents)}</td>
						<td class="num">{formatCents(payout.amountCents)}</td>
						<td>{payout.paidAt ? "Paid" : "Being paid"}</td>
					</tr>
				{:else}
					<tr class="empty"><td colspan="6">No payouts yet</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
	<p class="totals">Total paid: {formatCents(totalPaid)}</p>

	<h3 class="table-title">Payout method</h3>
	{#if showForm}
		<form method="POST" action="?/payoutDetails" use:enhance={save}>
			<label>
				Payout email
				<input type="email" name="payout-email" required autocomplete="email" value={payouts.email ?? accountEmail} />
			</label>
			<label>
				Name on your bank account
				<input name="payout-name" required maxlength="100" autocomplete="name" value={payouts.name ?? ""} />
			</label>
			<label>
				Your bank account's currency
				<select name="payout-currency" required value={payouts.currency ?? ""}>
					<option value="" disabled>Choose</option>
					{#each PAYOUT_CURRENCIES as currency}
						<option value={currency}>{currency}</option>
					{/each}
				</select>
			</label>
			<p class="hint">Wise emails this address to collect the money into your bank account. USD only for a bank account in the US. Currency not listed? Email us.</p>
			<div class="form-row">
				<button class="std-btn">Save</button>
				{#if hasMethod}<button type="button" class="row-link" onclick={() => editing = false}>Cancel</button>{/if}
			</div>
		</form>
		{#if !hasMethod}
			<p class="note">Your earnings are kept until you add one.</p>
		{/if}
	{:else}
		<div class="table-box">
			<table>
				<thead>
					<tr>
						<th>Payout email</th>
						<th>Name on bank account</th>
						<th class="col-currency">Currency</th>
						<th class="col-edit"></th>
					</tr>
				</thead>
				<tbody>
					<tr class="method">
						<td>{payouts.email}</td>
						<td>{payouts.name}</td>
						<td>{payouts.currency}</td>
						<td class="edit-cell"><button type="button" class="row-link" onclick={() => editing = true}>Edit</button></td>
					</tr>
				</tbody>
			</table>
		</div>
	{/if}
	{#if payouts.pendingEmail}
		<p class="note pending">Check {accountEmail} for a link to confirm {payouts.pendingEmail}.</p>
	{/if}
	{#if form?.failed === "payout"}
		<p class="error">{form.errors[0]}</p>
	{/if}
</section>

<style>
	.table-title {
		margin: 0 0 8px 4px;
		font-size: 0.95rem;
		font-weight: 600;
		color: rgba(0, 0, 0, 0.8);
	}
	.table-title:not(:first-child) {
		margin-top: 32px;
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
	table > :last-child > tr:last-child > * {
		border-bottom: none;
	}
	.num {
		text-align: right;
	}
	.col-date {
		width: 120px;
	}
	.col-money {
		width: 100px;
	}
	.col-status {
		width: 100px;
	}
	.col-currency {
		width: 90px;
	}
	.col-edit {
		width: 70px;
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
	.earned {
		color: #5a8a2a;
	}
	.quiet {
		color: rgba(0, 0, 0, 0.55);
	}
	.month {
		color: inherit;
		text-decoration: none;
	}
	.month:hover {
		text-decoration: underline;
	}
	.note {
		margin: 8px 0 0 4px;
		font-size: 0.85rem;
		color: rgba(0, 0, 0, 0.6);
	}
	.totals {
		display: flex;
		justify-content: flex-end;
		margin: 10px 0 0 0;
		color: rgba(0, 0, 0, 0.75);
		font-variant-numeric: tabular-nums;
	}
	.edit-cell {
		text-align: center;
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
	form {
		display: flex;
		flex-direction: column;
		align-items: start;
		gap: 10px;
		padding: 12px 14px;
		border: 1px solid #a9a9a9;
		font-size: 0.875rem;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 5px;
	}
	input, select {
		border: 1px solid lightgrey;
		border-bottom: 1px solid darkgrey;
		border-radius: 4px;
		padding: 6px 8px;
		width: 260px;
	}
	.hint {
		margin: 0;
		max-width: 60ch;
		font-size: 0.8rem;
		color: rgba(0, 0, 0, 0.55);
	}
	.form-row {
		display: flex;
		align-items: center;
		gap: 14px;
	}
	.error {
		margin: 8px 0 0 4px;
		color: #c62828;
	}
</style>
