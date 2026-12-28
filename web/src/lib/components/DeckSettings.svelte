<script>
	import { enhance } from "$app/forms"
	import SettingTitle from "$lib/components/SettingTitle.svelte"
	import FormErrors from "$lib/components/FormErrors.svelte"
	import RetentionIntervals from "$lib/components/RetentionIntervals.svelte"
	import { retentionFromPercent, percentText } from "$lib/retention.js"
	import { confirmModal } from "$lib/modals.svelte.js"

	// The settings every deck has and the user has too, a section each: a
	// deck's own on its Settings page, and on the user's (everywhere) what new
	// decks start with. A button under them writes the ones chosen to the
	// decks below: subdecks, whether there are any. On a marketplace deck
	// (taken) they are the studier's own.
	let { settings, form, fsrsParameters, everywhere = false, subdecks = false, taken = false } = $props();

	// what is typed, until it is saved
	let typedPercent = $state(null);
	let percent = $derived(typedPercent ?? percentText(settings.retention));
	let ladder = $derived(settings.puzzleLadder.join(", "));

	// a percent typed in full, "93" or "92.50", is shown as saved: "93.0", "92.5"
	const settleRetention = e => {
		const retention = retentionFromPercent(e.currentTarget.value);
		if (retention != null) typedPercent = percentText(retention);
	};

	// Overwrite asks which settings to write to the decks below, and writes
	// them as they are saved.
	const where = $derived(everywhere ? "all decks" : "subdecks");
	const overwritable = $derived([
		["reviewsInOrder", "Review order", settings.reviewsInOrder ? "in order" : "random"],
		["inOrder", "Subdeck progression", settings.inOrder ? "progression" : "open"],
		["retention", "Desired retention", `${percentText(settings.retention)}%`],
		["puzzleLadder", "Puzzle card intervals", settings.puzzleLadder.join(", ")]
	]);
	let chosen = $state([]);
	let overwriteForm = $state();
	const overwrite = async () => {
		chosen = [];
		const confirmed = await confirmModal({
			title: `Overwrite settings in ${where}`,
			body: overwriteChoices,
			confirmLabel: "Overwrite",
			disabled: () => chosen.length === 0
		});
		if (confirmed) overwriteForm.requestSubmit();
	};

	// without the form's reset once saved, which would show the choice made
	// before for a moment. One save of a form at a time: changed again during
	// it, the form is sent once more when it is done.
	const saving = new WeakMap();
	const keep = ({ formElement, formData, cancel }) => {
		if (saving.has(formElement)) {
			saving.set(formElement, true);
			cancel();
			return;
		}
		saving.set(formElement, false);
		return async ({ update, result }) => {
			const changed = saving.get(formElement);
			saving.delete(formElement);
			if (changed && formElement.isConnected) {
				formElement.requestSubmit();
				return;
			}
			await update({ reset: false });
			if (result.type !== "success") return;
			if (formData.has("ladder")) ladder = settings.puzzleLadder.join(", ");
			// a number typed since stays
			if (formData.has("retention") && retentionFromPercent(typedPercent) === retentionFromPercent(formData.get("retention"))) typedPercent = null;
		};
	};
	const save = e => e.currentTarget.requestSubmit();
</script>

{#snippet errors(name)}
	<FormErrors form={form?.setting === name && form.settingErrors ? { errors: form.settingErrors } : null} />
{/snippet}

{#snippet overwriteChoices()}
	<div class="overwrite-choices">
		{#each overwritable as [name, label, value]}
			<label class="radio-choice"><input type="checkbox" value={name} bind:group={chosen} />{label}: {value}</label>
		{/each}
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
	<SettingTitle title="Review order">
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
</section>

<section>
	<SettingTitle title="Subdeck progression">
		<p>
			Determines whether all subdecks are open from the start, or if the next
			subdeck unlocks once some proficiency in the previous one is achieved
			(100% of cards seen and 80% graduated to review state).
		</p>
		{#if taken}<p>This is your own choice; it starts as the author's.</p>{/if}
	</SettingTitle>
	{@render errors("inOrder")}
	{@render choices("inOrder", [{ value: "mixed", label: "Open" }, { value: "in-order", label: "Progression" }])}
</section>

<section>
	<SettingTitle title="Desired retention" id="desired-retention">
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
				oninput={e => typedPercent = e.currentTarget.value}
				onchange={settleRetention}
				aria-labelledby="desired-retention"
			/>%
		</label>
	</form>
	<RetentionIntervals retention={retentionFromPercent(percent)} weights={fsrsParameters} />
</section>

<section>
	<SettingTitle title="Puzzle card intervals" id="puzzle-cards">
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
</section>

<section>
	<h3>Overwrite settings in {where}</h3>
	{@render errors("overwrite")}
	<form method="POST" action="?/overwrite" class="overwrite-row" bind:this={overwriteForm} use:enhance={keep}>
		{#each chosen as name}<input type="hidden" name="setting" value={name} />{/each}
		<button type="button" class="std-btn" onclick={overwrite} disabled={!everywhere && !subdecks}>Overwrite</button>
		{#if form?.overwritten}<span class="saved">Overwritten.</span>{/if}
	</form>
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
	}
	.overwrite-choices {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.saved {
		color: var(--accent);
		font-size: 0.9rem;
	}
</style>
