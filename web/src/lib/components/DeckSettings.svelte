<script>
	import { enhance } from "$app/forms"
	import SettingTitle from "$lib/components/SettingTitle.svelte"
	import FormErrors from "$lib/components/FormErrors.svelte"
	import RetentionIntervals from "$lib/components/RetentionIntervals.svelte"
	import { retentionFromPercent, percentText } from "$lib/retention.js"
	import { confirmModal } from "$lib/modals.svelte.js"

	// The settings every deck has and the user has too, a section each: a
	// deck's own on its Settings page, and on the user's (everywhere) what new
	// decks start with. Under each, a button writes it to the decks below:
	// subdecks, whether there are any. On a marketplace deck (taken) they are
	// the studier's own.
	let { settings, form, fsrsParameters, everywhere = false, subdecks = false, taken = false } = $props();

	// what is typed, until the page's data changes
	let percent = $derived(percentText(settings.retention));
	let ladder = $derived(settings.puzzleLadder.join(", "));

	// a percent typed in full, "93" or "92.50", is shown as saved: "93.0", "92.5"
	const settleRetention = e => {
		const retention = retentionFromPercent(e.currentTarget.value);
		if (retention != null) percent = percentText(retention);
	};

	// Overwrite asks first, then sends its setting's form with this said in it.
	// No submit button of the form, as Enter in the field would press it.
	let overwriting = false;
	const overwriteWith = async (form, label) => {
		if (!form.reportValidity()) return;
		// as the form shows it: the choice's label, or what is typed
		const value = form.querySelector(".radio-choice:has(:checked)")?.textContent.trim().toLowerCase()
			?? (form.elements.retention ? `${percent}%` : ladder);
		const confirmed = await confirmModal({
			title: everywhere ? "Overwrite in all decks" : "Overwrite in subdecks",
			message: `Are you sure you want to set ${label} to ${value} in all ${everywhere ? "decks" : "subdecks"}?`,
			confirmLabel: "Overwrite"
		});
		if (!confirmed) return;
		overwriting = true;
		form.requestSubmit();
		overwriting = false;
	};

	// without the form's reset once saved, which would show the choice made
	// before for a moment
	const keep = ({ formData }) => {
		if (overwriting) formData.set("overwrite", "yes");
		return async ({ update, result }) => {
			await update({ reset: false });
			if (formData.has("ladder") && result.type === "success") ladder = settings.puzzleLadder.join(", ");
		};
	};
	const save = e => e.currentTarget.requestSubmit();
</script>

{#snippet errors(name)}
	<FormErrors form={form?.setting === name && form.settingErrors ? { errors: form.settingErrors } : null} />
{/snippet}

<!-- sends the setting's own form, so what it writes is what the form shows -->
{#snippet overwrite(name, label)}
	<div class="overwrite-row">
		<button type="button" class="std-btn" form="setting-{name}" onclick={e => overwriteWith(e.currentTarget.form, label)} disabled={!everywhere && !subdecks}>
			{everywhere ? "Overwrite in all decks" : "Overwrite in subdecks"}
		</button>
		{#if form?.setting === name && form.overwritten}
			<span class="saved">{everywhere ? "All decks have this now." : "All subdecks have this now."}</span>
		{/if}
	</div>
{/snippet}

{#snippet choices(name, options)}
	<form id="setting-{name}" method="POST" action="?/{name}" use:enhance={keep} onchange={save}>
		<div class="radio-choices">
			{#each options as option}
				<label class="radio-choice">
					<input type="radio" name="value" value={option.value} checked={(option.value === "in-order") === settings[name]} />
					{option.label}
				</label>
			{/each}
		</div>
	</form>
{/snippet}

<section>
	<SettingTitle title="Review order" note="The order due cards in review state are shown in.">
		<p>
			Determines whether due cards in review state are shown in random order or
			in the order of their position in the deck.
		</p>
		<p>
			New cards are always shown in order. A learning card goes to the front of
			the queue when due, behind any other learning cards already due.
		</p>
		{#if taken}<p>This is your own choice; it starts as the author's.</p>{/if}
	</SettingTitle>
	{@render errors("reviewsInOrder")}
	{@render choices("reviewsInOrder", [{ value: "mixed", label: "Random" }, { value: "in-order", label: "In order" }])}
	{@render overwrite("reviewsInOrder", "review order")}
</section>

<section>
	<SettingTitle title="Subdeck progression" note="Whether all subdecks are open from the start, or unlock one at a time.">
		<p>
			Determines whether all subdecks are open from the start, or if the next
			subdeck unlocks once some proficiency in the previous one is achieved
			(100% of cards seen and 80% graduated to review state).
		</p>
		{#if taken}<p>This is your own choice; it starts as the author's.</p>{/if}
	</SettingTitle>
	{@render errors("inOrder")}
	{@render choices("inOrder", [{ value: "mixed", label: "Open" }, { value: "in-order", label: "Progression" }])}
	{@render overwrite("inOrder", "subdeck progression")}
</section>

<section>
	<SettingTitle title="Desired retention" id="desired-retention" note="Target probability of recalling a card when the card is due.">
		<p>
			Target probability of recalling a card when the card is due. 80 to 95% is
			considered reasonable.
		</p>
		<p>
			A card gets its new interval the next time you review it. Puzzle cards do
			not use desired retention.
		</p>
	</SettingTitle>
	{@render errors("retention")}
	<form id="setting-retention" method="POST" action="?/retention" use:enhance={keep} onchange={save}>
		<label class="percent">
			<input
				type="number"
				name="retention"
				min="0.1"
				max="99.9"
				step="0.1"
				required
				value={percent}
				oninput={e => percent = e.currentTarget.value}
				onchange={settleRetention}
				aria-labelledby="desired-retention"
			/>%
		</label>
	</form>
	<RetentionIntervals retention={retentionFromPercent(percent)} weights={fsrsParameters} />
	{@render overwrite("retention", "desired retention")}
</section>

<section>
	<SettingTitle title="Puzzle card intervals" id="puzzle-cards" note="Days until a puzzle card is due again after each solve.">
		<p>
			Each number is the number of days in the future a solved puzzle card is
			scheduled for at each level. If set to 14, 60, 180, a card is scheduled for 14
			days after the first solve, 60 days after the second solve etc. A card is
			therefore shown 4 times. If an attempt is incorrect, the card is reset
			and scheduled for the next day.
		</p>
		{#if taken}<p>This is your own choice; it starts as the author's.</p>{/if}
	</SettingTitle>
	{@render errors("puzzleLadder")}
	<form id="setting-puzzleLadder" method="POST" action="?/puzzleLadder" class="ladder-form" use:enhance={keep}>
		<input name="ladder" bind:value={ladder} required autocomplete="off" aria-labelledby="puzzle-cards" />
		<button class="std-btn">Save</button>
	</form>
	{@render overwrite("puzzleLadder", "puzzle card intervals")}
</section>

<style>
	.percent {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}
	.percent input {
		width: 4.5em;
		padding: 4px 6px;
		font: inherit;
	}
	.ladder-form {
		display: flex;
		gap: 8px;
	}
	.ladder-form input {
		width: 280px;
		border: 1px solid rgba(0, 0, 0, 0.25);
		border-radius: 4px;
		padding: 6px 8px;
	}
	.overwrite-row {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-top: 4px;
	}
	.saved {
		color: var(--accent);
		font-size: 0.9rem;
	}
</style>
