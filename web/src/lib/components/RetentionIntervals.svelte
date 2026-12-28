<script>
	// What a desired retention means in days: the waits a new card goes
	// through when every answer is Good (lib/retention.js). Nothing while the
	// retention typed is not one.
	import { goodIntervals, waitText, percentText } from "$lib/retention.js"
	let { retention, weights = null } = $props();
	const waits = $derived(retention ? goodIntervals(retention, weights).map(waitText) : null);
</script>

{#if waits}
	<div class="intervals">
		<p class="table-note">
			Intervals between reviews of a card if you press good each time the card is due
			at {percentText(retention)}% desired retention
		</p>
		<div class="table-box">
			<table>
				<tbody>
					<tr>
						<th scope="row">Review no.</th>
						{#each waits as _, i}<th scope="col">{i + 1}</th>{/each}
						<th scope="col">...</th>
					</tr>
					<tr>
						<th scope="row">Next review in</th>
						{#each waits as wait}<td>{wait}</td>{/each}
						<td>...</td>
					</tr>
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
	.table-note {
		margin: 0 0 6px 0;
		max-width: 65ch;
		font-size: 0.9rem;
		color: rgba(0, 0, 0, 0.6);
	}
	.table-box {
		width: fit-content;
		border: 1px solid #a9a9a9;
	}
	table {
		border-collapse: collapse;
		font-variant-numeric: tabular-nums;
	}
	th,
	td {
		padding: 4px 8px;
		text-align: left;
		white-space: nowrap;
		border-right: 1px solid #d4d4d4;
	}
	th {
		font-weight: 600;
		font-size: 0.8rem;
		color: black;
		background-color: #e6e6e6;
		border-right-color: #c4c4c4;
	}
	td {
		font-size: 0.875rem;
		color: #333;
	}
	tr:first-child th {
		border-bottom: 1px solid #a9a9a9;
	}
	th:last-child,
	td:last-child {
		border-right: none;
	}
</style>
