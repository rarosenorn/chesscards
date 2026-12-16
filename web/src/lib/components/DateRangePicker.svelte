<script>
	import { tick } from "svelte"
	import { PRESETS, dayOf, rangeOf, rangeQuery, rangeDays } from "$lib/author-sales.js"
	import ChevronLeft from "$lib/icons/ChevronLeft.svelte"
	import ChevronRight from "$lib/icons/ChevronRight.svelte"

	// range: { preset, fromDay, toDay, today } as rangeOf gives it; earliest:
	// the first day a sale could be made, or null; onpick gets the query of
	// the range picked
	let { range, earliest = null, onpick, disabled = false } = $props();

	const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
	const monthOf = day => day.slice(0, 7);
	const shiftMonth = (month, by) => {
		const date = new Date(`${month}-01T00:00:00Z`);
		date.setUTCMonth(date.getUTCMonth() + by);
		return date.toISOString().slice(0, 7);
	}

	let open = $state(false);
	let root = $state();
	let trigger = $state();
	let fromField = $state();
	let view = $state("");
	let anchor = $state(null);
	let hover = $state(null);
	let typedFrom = $state("");
	let typedTo = $state("");
	let invalid = $state({ from: false, to: false });
	let own = $state(false);

	const show = () => {
		view = monthOf(range.toDay ?? range.today);
		own = false;
		anchor = null;
		hover = null;
		typedFrom = range.fromDay ?? "";
		typedTo = range.toDay ?? "";
		invalid = { from: false, to: false };
		open = true;
	}
	const close = (refocus = false) => {
		open = false;
		if (refocus) trigger?.focus();
	}
	const pick = query => {
		close();
		onpick(query);
	}
	const pickDays = (a, b) => pick(rangeQuery(a <= b ? { fromDay: a, toDay: b } : { fromDay: b, toDay: a }));

	let labels = $derived([
		...Object.keys(PRESETS).map(preset => rangeOf(new URLSearchParams({ range: preset }), new Date(`${range.today}T00:00:00Z`), earliest)),
		...(range.preset ? [] : [range])
	]);

	let firstMonth = $derived(monthOf(earliest && earliest < range.today ? earliest : range.today));
	let lastMonth = $derived(monthOf(range.today));

	let days = $derived.by(() => {
		if (!view) return [];
		const first = new Date(`${view}-01T00:00:00Z`);
		const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
		const blanks = (first.getUTCDay() + 6) % 7;
		return [
			...Array.from({ length: blanks }, () => null),
			...Array.from({ length: count }, (_, i) => `${view}-${String(i + 1).padStart(2, "0")}`)
		];
	});
	let monthName = $derived(view && new Date(`${view}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }));
	const dayName = day => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

	let shaded = $derived.by(() => {
		if (anchor) {
			const other = hover ?? anchor;
			return anchor <= other ? [anchor, other] : [other, anchor];
		}
		return !own && range.fromDay ? [range.fromDay, range.toDay] : null;
	});
	let chosen = $derived(own || !range.preset ? "custom" : range.preset);

	const clickDay = day => {
		if (!anchor) {
			own = true;
			anchor = day;
			typedFrom = day;
			typedTo = "";
			return;
		}
		pickDays(anchor, day);
	}

	const typed = text => {
		own = true;
		const day = dayOf(text.trim());
		if (day) view = monthOf(text.trim()) < lastMonth ? monthOf(text.trim()) : lastMonth;
	}
	const applyTyped = () => {
		const from = dayOf(typedFrom.trim()) && typedFrom.trim();
		const to = dayOf(typedTo.trim()) && typedTo.trim();
		invalid = { from: !from || from > range.today, to: !to };
		if (invalid.from || invalid.to) return;
		pickDays(from, to > range.today ? range.today : to);
	}
	const chooseOwn = async () => {
		own = true;
		anchor = null;
		typedFrom = "";
		typedTo = "";
		invalid = { from: false, to: false };
		await tick();
		fromField?.focus();
		fromField?.select();
	}

	const onWindowPointer = e => {
		if (open && root && !root.contains(e.target)) close();
	}
	const onKeydown = e => {
		if (open && e.key === "Escape") {
			e.preventDefault();
			close(true);
		}
	}
</script>

{#snippet label(shown)}
	{shown.fromDay ? rangeDays(shown) : PRESETS[shown.preset]}
{/snippet}

<svelte:window onpointerdown={onWindowPointer} onkeydown={onKeydown} />

<div class="range-picker" bind:this={root}>
	<button
		class="trigger"
		bind:this={trigger}
		aria-haspopup="dialog"
		aria-expanded={open}
		{disabled}
		onclick={() => open ? close() : show()}
	>
		<span class="labels">
			{#each labels as other, i (i)}
				<span class="label unseen" aria-hidden="true">{@render label(other)}</span>
			{/each}
			<span class="label">{@render label(range)}</span>
		</span>
		<span class="caret"></span>
	</button>
	{#if open}
		<div class="popover" role="dialog" aria-label="Dates">
			<div class="presets">
				{#each Object.entries(PRESETS) as [preset, name] (preset)}
					<button
						aria-current={chosen === preset ? "true" : undefined}
						onclick={() => pick(rangeQuery({ preset }))}
					>{name}</button>
				{/each}
				<button aria-current={chosen === "custom" ? "true" : undefined} onclick={chooseOwn}>Custom</button>
			</div>
			<div class="custom">
				<div class="typed">
					<label>
						From
						<input
							bind:this={fromField}
							bind:value={typedFrom}
							oninput={() => typed(typedFrom)}
							onkeydown={e => e.key === "Enter" && applyTyped()}
							placeholder="YYYY-MM-DD"
							aria-invalid={invalid.from || undefined}
						>
					</label>
					<label>
						To
						<input
							bind:value={typedTo}
							oninput={() => typed(typedTo)}
							onkeydown={e => e.key === "Enter" && applyTyped()}
							placeholder="YYYY-MM-DD"
							aria-invalid={invalid.to || undefined}
						>
					</label>
					<button class="apply" onclick={applyTyped}>Apply</button>
				</div>
				<div class="month-bar">
					<button class="step" class:hidden={view <= firstMonth} aria-label="Previous month" onclick={() => view = shiftMonth(view, -1)}><ChevronLeft /></button>
					<span class="month-name">{monthName}</span>
					<button class="step" class:hidden={view >= lastMonth} aria-label="Next month" onclick={() => view = shiftMonth(view, 1)}><ChevronRight /></button>
				</div>
				<div class="grid" role="group" aria-label={monthName}>
					{#each WEEKDAYS as weekday (weekday)}
						<span class="weekday">{weekday}</span>
					{/each}
					{#each days as day, i (day ?? `blank-${i}`)}
						{#if day == null}
							<span></span>
						{:else}
							<button
								class="day"
								class:in={shaded && day >= shaded[0] && day <= shaded[1]}
								class:end={shaded && (day === shaded[0] || day === shaded[1])}
								disabled={day > range.today}
								aria-label={dayName(day)}
								onclick={() => clickDay(day)}
								onpointerenter={() => hover = day}
							>{Number(day.slice(8))}</button>
						{/if}
					{/each}
				</div>
			</div>
		</div>
	{/if}
</div>

<style>
	.range-picker {
		position: relative;
	}
	.trigger {
		box-sizing: border-box;
		height: 26px;
		display: inline-flex;
		align-items: center;
		gap: 8px;
		padding: 0 8px 0 10px;
		border: 1px solid #a9a9a9;
		border-radius: 0;
		font: inherit;
		font-size: 0.85rem;
		color: #333;
		background-color: white;
		cursor: pointer;
	}
	.trigger:disabled {
		color: rgba(0, 0, 0, 0.35);
		background-color: #f6f6f6;
		cursor: default;
	}
	.trigger:disabled .caret {
		background-color: rgba(0, 0, 0, 0.3);
	}
	.trigger:not(:disabled):hover {
		background-color: #f4f4f4;
	}
	.labels {
		display: grid;
		justify-items: start;
	}
	.label {
		grid-area: 1 / 1;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	.unseen {
		visibility: hidden;
	}
	.caret {
		width: 8px;
		height: 5px;
		margin-left: 2px;
		background-color: #555;
		clip-path: polygon(0 0, 100% 0, 50% 100%);
	}
	.popover {
		position: absolute;
		top: calc(100% + 4px);
		left: 0;
		z-index: 20;
		display: flex;
		border: 1px solid #a9a9a9;
		background-color: white;
		box-shadow: 0 4px 14px rgba(0, 0, 0, 0.14);
		font-size: 0.85rem;
	}
	.presets {
		display: flex;
		flex-direction: column;
		padding: 6px 0;
		border-right: 1px solid #d4d4d4;
	}
	.presets button {
		padding: 5px 16px 5px 12px;
		border: none;
		background: none;
		font: inherit;
		color: #333;
		text-align: left;
		white-space: nowrap;
		cursor: pointer;
	}
	.presets button:hover {
		background-color: #ececec;
	}
	.presets [aria-current] {
		font-weight: 600;
		color: black;
		background-color: #e6e6e6;
	}
	.custom {
		padding: 10px 12px 12px;
	}
	.typed {
		display: flex;
		align-items: flex-end;
		gap: 6px;
		margin-bottom: 10px;
	}
	.typed label {
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-size: 0.75rem;
		color: rgba(0, 0, 0, 0.6);
	}
	.typed input {
		box-sizing: border-box;
		width: calc(10ch + 16px);
		height: 26px;
		padding: 0 6px;
		border: 1px solid #a9a9a9;
		border-radius: 0;
		font: inherit;
		font-size: 0.85rem;
		font-variant-numeric: tabular-nums;
		color: #333;
	}
	.typed input[aria-invalid] {
		border-color: #c62828;
	}
	.apply {
		box-sizing: border-box;
		height: 26px;
		padding: 0 10px;
		border: 1px solid #a9a9a9;
		border-radius: 0;
		font: inherit;
		font-size: 0.85rem;
		color: #333;
		background-color: #efefef;
		cursor: pointer;
	}
	.apply:hover {
		background-color: #e2e2e2;
	}
	.month-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 4px;
	}
	.month-name {
		font-weight: 600;
		color: black;
	}
	.step {
		display: inline-flex;
		padding: 3px;
		border: none;
		border-radius: 4px;
		background: none;
		font-size: 1.1rem;
		color: rgba(0, 0, 0, 0.6);
		cursor: pointer;
	}
	.step:hover {
		color: black;
		background-color: rgba(0, 0, 0, 0.06);
	}
	.step.hidden {
		visibility: hidden;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(7, 32px);
		row-gap: 2px;
		font-variant-numeric: tabular-nums;
	}
	.weekday {
		padding: 2px 0 4px;
		text-align: center;
		font-size: 0.75rem;
		color: rgba(0, 0, 0, 0.5);
	}
	.day {
		height: 26px;
		padding: 0;
		border: none;
		background: none;
		font: inherit;
		color: #333;
		cursor: pointer;
	}
	.day:hover {
		background-color: #dcdcdc;
	}
	.day.in {
		background-color: #e6e6e6;
	}
	.day.end {
		color: var(--accent-text);
		background-color: var(--accent);
	}
	.day:disabled {
		color: rgba(0, 0, 0, 0.25);
		background: none;
		cursor: default;
	}
</style>
