<script>
	import { tick } from "svelte"
	import { enhance } from "$app/forms"
	import StandardLayout from "$lib/components/StandardLayout.svelte"
	import FormErrors from "$lib/components/FormErrors.svelte"
	import { typedConfirmModal } from "$lib/modals.svelte.js"
	import { confirmDeckDelete } from "$lib/deck-delete.js"
	import { retentionFromPercent, percentText } from "$lib/retention.js"
	import RetentionIntervals from "$lib/components/RetentionIntervals.svelte"

	let { data, form } = $props();

	// whether there are decks inside it to unlock in turn (inOrder) or have open
	let holdsDecks = $derived(data.deck.decks.length > 1);
	// decks of the user's own inside it, the ones that can take its tactic ladder
	let holdsOwnDecks = $derived(data.deck.decks.some(entry => !entry.bought && entry.id !== data.deck.id));
	// a marketplace deck taken, as against a deck inside one
	let isTaken = $derived(data.deck.isMarketplace && data.deck.id === data.deck.instanceId);
	// a marketplace deck taken somewhere inside it, which deleting it does not take
	let takenInside = $derived(data.deck.decks.some(entry => entry.bought && entry.id === entry.instance_id && entry.id !== data.deck.id));

	// a ladder said in words: "14, 60 and 180 days"
	const days = ladder => ladder.length === 1
		? `${ladder[0]} day${ladder[0] === 1 ? "" : "s"}`
		: `${ladder.slice(0, -1).join(", ")} and ${ladder.at(-1)} days`;

	const percent = retention => `${percentText(retention)}%`;

	// the deck's own retention, typed in percents to one decimal, or the one above it;
	// Own starts from the one above. Derived, so the page turned to another
	// deck (the switcher keeps the tab) shows that deck's; picking and typing
	// override it until the page's data changes.
	let retentionMode = $derived(data.deck.retention == null ? "inherit" : "own");
	let ownPercent = $derived(percentText(data.deck.retention ?? data.deck.parentRetention));
	// a percent typed in full, "93" or "92.50", is shown as saved: "93.0", "92.5"
	const settleRetention = e => {
		const retention = retentionFromPercent(e.currentTarget.value);
		if (retention != null) ownPercent = percentText(retention);
	};
	// the input next to Own is drawn once Own is picked: wait for it, so the
	// save it starts sends the number
	const saveRetention = async e => {
		const form = e.currentTarget;
		await tick();
		form.requestSubmit();
	};

	let ladderSaves = $state(0);
	let deleteForm = $state();
	let resetForm = $state();

	const confirmReset = async () => {
		const confirmed = await typedConfirmModal({
			title: "Reset deck",
			message: "Resetting deck deletes all progress",
			requiredText: data.deck.name,
			confirmLabel: "Reset deck"
		});
		if (confirmed) resetForm.requestSubmit();
	}

	const confirmDelete = async () => {
		const confirmed = await confirmDeckDelete({ name: data.deck.name, taken: isTaken, takenInside });
		if (confirmed) deleteForm.requestSubmit();
	}

	const listed = parts => parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
</script>

<StandardLayout>
	{#if !data.deck.isMarketplace}
	<section>
		<h3>Deck name</h3>
		<FormErrors form={form} />
		<form method="POST" action="?/rename" class="rename-form">
			<input
				name="name"
				value={form?.name ?? data.deck.name}
				required
				maxlength="100"
				autocomplete="off"
			/>
			<button class="std-btn">Rename</button>
		</form>
	</section>

	<section>
		<h3>Marketplace</h3>
		{#if data.uploadRequest?.status === "pending"}
			<p class="status status-pending">
				Upload request for "{data.uploadRequest.name}" is pending review ({data.uploadRequest.theme}).
			</p>
		{:else if data.listing}
			{#if data.listing.takenDownReason}
				<p class="section-note">
					"{data.listing.name}" was {data.listing.removed ? "removed for everyone" : "taken down"} by Chesscards: {data.listing.takenDownReason}
				</p>
			{:else if data.listing.onSale}
				<p class="status status-approved">
					This deck is on the marketplace as "{data.listing.name}".
				</p>
			{:else}
				<p class="section-note">
					"{data.listing.name}" is unpublished: only those who have it can see it on the marketplace.
				</p>
			{/if}
			{#if data.listing.changes?.status === "pending"}
				<p class="section-note">Changes to the {listed(data.listing.changes.parts)} are waiting for review.</p>
			{:else if data.listing.changes?.status === "rejected"}
				<p class="section-note">
					Changes to the {listed(data.listing.changes.parts)} were rejected: "{data.listing.changes.rejectionReason}"
				</p>
			{/if}
			<div class="listing-actions">
				<a class="std-btn upload-btn" href="/my-flashcards/{data.deck.id}/request-changes">Request changes</a>
				<a class="std-btn upload-btn" href="/author">Author dashboard</a>
			</div>
		{:else if data.uploadRequest?.status === "approved"}
			<p class="status status-approved">
				This deck is on the marketplace as "{data.uploadRequest.name}" ({data.uploadRequest.theme}).
			</p>
		{:else if data.holdsTaken}
			<p class="section-note">
				A marketplace deck sits inside this deck, so it cannot be shared:
				only what is your own can go on the marketplace.
			</p>
		{:else}
			{#if data.uploadRequest?.status === "rejected"}
				<p class="status status-rejected">
					Your upload request was rejected{data.uploadRequest.rejectionReason ? `: "${data.uploadRequest.rejectionReason}"` : ""}.
					You can request again.
				</p>
			{/if}
			<p class="section-note">Share this deck on the marketplace for others to use.</p>
			<a class="std-btn upload-btn" href="/my-flashcards/{data.deck.id}/request-upload">
				Request upload to marketplace
			</a>
		{/if}
	</section>
	{/if}

	<!-- said at the top of the list only: everything inside follows it -->
	{#if data.deck.ancestors.length === 0}
	<section>
		<h3>Review order</h3>
		<p class="section-note">
			Determines whether due cards in review state are shown in the order of
			their position in the deck or in random order. (New cards are always shown
			in order. A learning card goes to the front of the queue when due, behind
			any other learning cards already due.)
			{#if data.deck.isMarketplace}This is your own choice; it starts as the author's.{/if}
		</p>
		<form method="POST" action="?/reviewsInOrder" use:enhance onchange={e => e.currentTarget.requestSubmit()}>
			<div class="pills">
				{#each [{ value: "in-order", label: "In order" }, { value: "mixed", label: "Random" }] as option}
					{@const chosen = (option.value === "in-order") === data.deck.reviewsInOrder}
					<label class="pill" class:selected={chosen}>
						<input type="radio" name="value" value={option.value} checked={chosen} />
						{option.label}
					</label>
				{/each}
			</div>
		</form>
	</section>
	{/if}

	<!-- nothing to order without decks inside, so the choice only appears with them -->
	{#if holdsDecks}
	<section>
		<h3>Subdeck progression</h3>
		<p class="section-note">
			Determines whether all subdecks are open from the start, or if the next
			subdeck unlocks once some proficiency in the previous one is achieved
			(100% of cards seen and 80% graduated to review state).
			{#if data.deck.isMarketplace}This is your own choice; it starts as the author's.{/if}
		</p>
		<form method="POST" action="?/inOrder" use:enhance onchange={e => e.currentTarget.requestSubmit()}>
			<div class="pills">
				{#each [{ value: "mixed", label: "Open" }, { value: "in-order", label: "Progression" }] as option}
					{@const chosen = (option.value === "in-order") === data.deck.inOrder}
					<label class="pill" class:selected={chosen}>
						<input type="radio" name="value" value={option.value} checked={chosen} />
						{option.label}
					</label>
				{/each}
			</div>
		</form>
	</section>
	{/if}

	<!-- the studier's own, on a marketplace deck too -->
	<section>
		<h3 id="deck-retention">Desired retention</h3>
		<p class="section-note">
			How likely you are to remember this deck's cards when they come back. 80 to
			95% is considered reasonable.
			{data.deck.ancestors.length ? "Same as above takes the deck above's" : "As in Settings takes the one in your Settings"}{#if holdsDecks}, and the decks inside take this deck's unless they have their own{/if}.
		</p>
		<FormErrors form={form?.retentionErrors ? { errors: form.retentionErrors } : null} />
		<form
			method="POST"
			action="?/retention"
			use:enhance={() => async ({ update }) => update({ reset: false })}
			onchange={saveRetention}
		>
			<div class="pills" role="radiogroup" aria-labelledby="deck-retention">
				<label class="pill" class:selected={retentionMode === "inherit"}>
					<input type="radio" name="retention-mode" value="inherit" bind:group={retentionMode} />
					{data.deck.ancestors.length ? "Same as above" : "As in Settings"} ({percent(data.deck.parentRetention)})
				</label>
				<label class="pill" class:selected={retentionMode === "own"}>
					<input type="radio" name="retention-mode" value="own" bind:group={retentionMode} />
					Own
				</label>
				{#if retentionMode === "own"}
					<label class="percent">
						<input
							type="number"
							name="retention"
							min="0.1"
							max="99.9"
							step="0.1"
							required
							value={ownPercent}
							oninput={e => ownPercent = e.currentTarget.value}
							onchange={settleRetention}
							aria-label="This deck's desired retention"
						/>%
					</label>
				{/if}
			</div>
		</form>
		<RetentionIntervals
			retention={retentionMode === "own" ? retentionFromPercent(ownPercent) : data.deck.parentRetention}
			weights={data.fsrsParameters}
		/>
		{#if holdsDecks}
			<form method="POST" action="?/retentionInside" use:enhance class="follow-row">
				<button class="std-btn">Use for all decks inside</button>
				{#if form?.followed === "retention"}<span class="saved">The decks inside follow this deck now.</span>{/if}
			</form>
		{/if}
	</section>

	<!-- the author's on a marketplace deck, so there only said -->
	<section>
		<h3>Tactic cards</h3>
		{#if data.deck.isMarketplace}
			<p class="section-note">
				A tactic card is shown {data.deck.decks[0].ladder.length + 1} times: when new, then
				after {days(data.deck.decks[0].ladder)}, and is retired when the last one is solved.
				A miss starts it over. This is the author's.
			</p>
		{:else}
			<p class="section-note">
				Each number is the days a solved tactic card waits before it comes back.
				With {data.deck.decks[0].ladder.join(", ")}, a card is shown
				{data.deck.decks[0].ladder.length + 1} times and is retired when the last one is
				solved; a miss starts it over.
				Left empty, it is the {data.deck.ancestors.length ? "deck above's" : "default"}:
				{data.deck.parentLadder.join(", ")}.
				{#if holdsOwnDecks}The decks inside take it unless they have their own.{/if}
			</p>
			<FormErrors form={form?.ladderErrors ? { errors: form.ladderErrors } : null} />
			<form method="POST" action="?/tacticLadder" class="rename-form" use:enhance={() => async ({ update, result }) => {
				await update({ reset: false });
				if (result.type === "success") ladderSaves++;
			}}>
				{#key ladderSaves}
					<input
						name="ladder"
						value={form?.ladder ?? (data.deck.tacticLadder ?? data.deck.parentLadder).join(", ")}
						autocomplete="off"
					/>
				{/key}
				<button class="std-btn">Save</button>
			</form>
			{#if holdsOwnDecks}
				<form method="POST" action="?/ladderInside" use:enhance class="follow-row">
					<button class="std-btn">Use for all decks inside</button>
					{#if form?.followed === "ladder"}<span class="saved">The decks inside follow this deck now.</span>{/if}
				</form>
			{/if}
		{/if}
	</section>

	<!-- the danger zone is the one section a marketplace deck also gets:
	     resetting the progress is the studier's, and a deck taken can be
	     removed; deleting a deck stays its owner's -->
	<section class="danger-zone">
		<h3>Danger zone</h3>
		{#if form?.cards != null}
			<p class="status status-approved">
				Reset {form.cards} card{form.cards === 1 ? "" : "s"}.
			</p>
		{/if}
		<div class="danger-actions">
			<!-- the cards under it are new again, its articles unread again -->
			<form
				bind:this={resetForm}
				method="POST"
				action="?/reset"
				use:enhance={() => async ({ update }) => {
					await update();
				}}
			>
				<button type="button" class="danger-button" onclick={confirmReset}>Reset deck</button>
			</form>
			{#if !data.deck.isMarketplace || isTaken}
			<form
				bind:this={deleteForm}
				method="POST"
				action="?/delete"
				use:enhance={() => {
					return ({ update }) => {
						update({ invalidateAll: false })
					}
				}}
			>
				<button type="button" class="danger-button" onclick={confirmDelete}>{isTaken ? "Remove deck" : "Delete deck"}</button>
			</form>
			{/if}
		</div>
	</section>
</StandardLayout>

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
	section {
		display: flex;
		flex-direction: column;
		align-items: start;
		gap: 8px;
		padding: 18px 0;
	}
	section + section {
		border-top: 1px solid rgba(0, 0, 0, 0.1);
	}
	section:first-child {
		padding-top: 0;
	}
	h3 {
		margin: 0;
		font-size: 1.05rem;
	}
	.section-note {
		margin: 0;
		max-width: 65ch;
		font-size: 0.9rem;
		color: rgba(0, 0, 0, 0.6);
	}
	h3 + .section-note {
		margin-top: -6px;
	}
	.rename-form {
		display: flex;
		gap: 8px;
	}
	.rename-form input {
		width: 280px;
		border: 1px solid rgba(0, 0, 0, 0.25);
		border-radius: 4px;
		padding: 6px 8px;
	}
	.status {
		margin: 0;
		padding: 8px 12px;
		border-radius: 5px;
		font-size: 0.95rem;
	}
	.status-pending {
		background-color: #fff7e0;
		border: 1px solid #e6d9a8;
	}
	.status-approved {
		background-color: #edf7ed;
		border: 1px solid #b7dcb9;
	}
	.status-rejected {
		background-color: #fdecea;
		border: 1px solid #f2b8b5;
		color: #c62828;
	}
	.upload-btn {
		text-decoration: none;
		color: inherit;
	}
	.listing-actions {
		display: flex;
		gap: 8px;
	}
	/* the in order / mixed choice, as the profile draws its choices */
	.pills {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.pill {
		border: 1px solid rgba(0, 0, 0, 0.25);
		border-radius: 16px;
		padding: 4px 12px;
		cursor: pointer;
		font-size: 0.9rem;
		color: rgba(0, 0, 0, 0.75);
	}
	.pill:hover {
		background-color: gainsboro;
	}
	.pill.selected {
		background-color: var(--accent);
		border-color: var(--accent);
		color: var(--accent-text);
	}
	/* the radio itself is visually hidden; keyboard focus shows on the pill */
	.pill input {
		position: absolute;
		opacity: 0;
		width: 0;
		height: 0;
	}
	.pill:has(input:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
	.follow-row {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.saved {
		color: var(--accent);
		font-size: 0.9rem;
	}
	.danger-actions {
		display: flex;
		gap: 8px;
	}
	.danger-button {
		color: #c62828;
		background-color: white;
		border: 1px solid #c62828;
		border-radius: 5px;
		padding: 6px 14px;
		cursor: pointer;
	}
	.danger-button:hover {
		color: white;
		background-color: #c62828;
	}
</style>
