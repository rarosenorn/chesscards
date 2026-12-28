<script>
	import { enhance } from "$app/forms"
	import FormErrors from "$lib/components/FormErrors.svelte"
	import RetentionIntervals from "$lib/components/RetentionIntervals.svelte"
	import { retentionFromPercent, percentText } from "$lib/retention.js"

	// The settings every deck has and the user has too, a section each: a
	// deck's own on its Settings page, and on the user's (everywhere) what new
	// decks start with. Under each, a button writes it to the decks below:
	// subdecks, whether there are any; ownSubdecks, any of the user's own,
	// the ones that can take a tactic ladder. On a marketplace deck (taken)
	// the ladder is the author's, so there only said.
	let { settings, form, fsrsParameters, everywhere = false, subdecks = false, ownSubdecks = false, taken = false } = $props();

	// what is typed, until the page's data changes
	let percent = $derived(percentText(settings.retention));
	let ladder = $derived(settings.tacticLadder.join(", "));

	// a percent typed in full, "93" or "92.50", is shown as saved: "93.0", "92.5"
	const settleRetention = e => {
		const retention = retentionFromPercent(e.currentTarget.value);
		if (retention != null) percent = percentText(retention);
	};

	// without the form's reset once saved, which would show the choice made
	// before for a moment
	const keep = () => ({ update }) => update({ reset: false });
	const keepLadder = () => async ({ update, result }) => {
		await update({ reset: false });
		if (result.type === "success") ladder = settings.tacticLadder.join(", ");
	};
	const save = e => e.currentTarget.requestSubmit();

	// a ladder said in words: "14, 60 and 180 days"
	const days = ladder => ladder.length === 1
		? `${ladder[0]} day${ladder[0] === 1 ? "" : "s"}`
		: `${ladder.slice(0, -1).join(", ")} and ${ladder.at(-1)} days`;
</script>

{#snippet errors(name)}
	<FormErrors form={form?.setting === name && form.settingErrors ? { errors: form.settingErrors } : null} />
{/snippet}

<!-- a button of the setting's own form, so what it writes is what the form shows -->
{#snippet overwrite(name, enabled = subdecks)}
	<div class="overwrite-row">
		<button class="std-btn" form="setting-{name}" name="overwrite" value="yes" disabled={!everywhere && !enabled}>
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
	<h3>Review order</h3>
	<p class="section-note">
		Determines whether due cards in review state are shown in random order or
		in the order of their position in the deck. (New cards are always shown
		in order. A learning card goes to the front of the queue when due, behind
		any other learning cards already due.)
		{#if everywhere}New decks start with this. A marketplace deck starts with its author's.
		{:else if taken}This is your own choice; it starts as the author's.{/if}
	</p>
	{@render errors("reviewsInOrder")}
	{@render choices("reviewsInOrder", [{ value: "mixed", label: "Random" }, { value: "in-order", label: "In order" }])}
	{@render overwrite("reviewsInOrder")}
</section>

<section>
	<h3>Subdeck progression</h3>
	<p class="section-note">
		Determines whether all subdecks are open from the start, or if the next
		subdeck unlocks once some proficiency in the previous one is achieved
		(100% of cards seen and 80% graduated to review state).
		{#if everywhere}New decks start with this. A marketplace deck starts with its author's.
		{:else if taken}This is your own choice; it starts as the author's.{/if}
	</p>
	{@render errors("inOrder")}
	{@render choices("inOrder", [{ value: "mixed", label: "Open" }, { value: "in-order", label: "Progression" }])}
	{@render overwrite("inOrder")}
</section>

<section>
	<h3 id="desired-retention">Desired retention</h3>
	<p class="section-note">
		How likely you are to remember a card when it comes back. 80 to 95% is
		considered reasonable. Higher means more reviews: 95% takes about 1.5 to 2×
		the reviews of 90%.
		{#if everywhere}New decks start with this.{/if}
	</p>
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
	{@render overwrite("retention")}
</section>

<section>
	<h3 id="tactic-cards">Tactic cards</h3>
	{#if taken}
		<p class="section-note">
			A tactic card is shown {settings.tacticLadder.length + 1} times: when new, then
			after {days(settings.tacticLadder)}, and is retired when the last one is solved.
			A miss starts it over. This is the author's.
		</p>
	{:else}
		<p class="section-note">
			Each number is the days a solved tactic card waits before it comes back.
			With {settings.tacticLadder.join(", ")}, a card is shown
			{settings.tacticLadder.length + 1} times and is retired when the last one is
			solved; a miss starts it over.
			{#if everywhere}New decks start with this. A marketplace deck keeps its author's.{/if}
		</p>
		{@render errors("tacticLadder")}
		<form id="setting-tacticLadder" method="POST" action="?/tacticLadder" class="ladder-form" use:enhance={keepLadder}>
			<input name="ladder" bind:value={ladder} required autocomplete="off" aria-labelledby="tactic-cards" />
			<button class="std-btn">Save</button>
		</form>
		{@render overwrite("tacticLadder", ownSubdecks)}
	{/if}
</section>

<style>
	.section-note {
		margin: 0;
		max-width: 65ch;
		font-size: 0.9rem;
		color: rgba(0, 0, 0, 0.6);
	}
	h3 + .section-note {
		margin-top: -6px;
	}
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
