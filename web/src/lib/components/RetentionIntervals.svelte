<script>
	// What a desired retention means in days: the waits a new card goes
	// through when every answer is Good (lib/retention.js). Nothing while the
	// retention typed is not one.
	import { goodIntervals, waitText } from "$lib/retention.js"
	let { retention, weights = null } = $props();
	const waits = $derived(retention ? goodIntervals(retention, weights).map(waitText) : null);
</script>

{#if waits}
	<div class="intervals">
		<p class="table-title">If you press Good every time</p>
		<div class="table-box">
			<table>
				<thead>
					<tr><th>Review</th><th>Due again in</th></tr>
				</thead>
				<tbody>
					{#each waits as wait, i}
						<tr><td>{i + 1}</td><td>{wait}</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
	</div>
{/if}

<style>
	/* the Author dashboard's tables, small */
	.intervals {
		margin: 12px 0;
	}
	.table-title {
		margin: 0 0 4px 4px;
		font-size: 0.9rem;
		font-weight: 600;
		color: rgba(0, 0, 0, 0.8);
	}
	.table-box {
		width: fit-content;
		border: 1px solid #a9a9a9;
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
	}
	td {
		padding: 3px 8px;
		font-size: 0.875rem;
		color: #333;
		border-bottom: 1px solid #d4d4d4;
	}
	th:first-child {
		width: 70px;
		border-right: 1px solid #c4c4c4;
	}
	td:first-child {
		border-right: 1px solid #d4d4d4;
	}
	th:last-child {
		width: 120px;
	}
	tr:last-child td {
		border-bottom: none;
	}
	tbody tr:nth-child(even) td {
		background-color: #f4f4f4;
	}
	tbody tr:hover td {
		background-color: #ececec;
	}
</style>
