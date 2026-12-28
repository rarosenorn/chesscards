<script>
	import { tick } from "svelte"
	import { enhance } from "$app/forms"
	import StandardLayout from "$lib/components/StandardLayout.svelte"
	import FormErrors from "$lib/components/FormErrors.svelte"
	import { typedConfirmModal } from "$lib/modals.svelte.js"
	import { confirmDeckDelete } from "$lib/deck-delete.js"
	import DeckSettings from "$lib/components/DeckSettings.svelte"

	let { data, form } = $props();

	// a marketplace deck taken, as against a deck inside one
	let isTaken = $derived(data.deck.isMarketplace && data.deck.id === data.deck.instanceId);
	// a marketplace deck taken somewhere inside it, which deleting it does not take
	let takenInside = $derived(data.deck.decks.some(entry => entry.bought && entry.id === entry.instance_id && entry.id !== data.deck.id));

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
<div class="sections">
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
	{/if}

	<DeckSettings
		settings={data.deck}
		{form}
		fsrsParameters={data.fsrsParameters}
		subdecks={data.deck.decks.length > 1}
		taken={data.deck.isMarketplace}
	/>

	{#if !data.deck.isMarketplace}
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

	{#if data.deck.isMarketplace}
	<section>
		<h3>Author's settings</h3>
		<p class="section-note">
			Sets Review order, Subdeck progression and Tactic cards in this
			deck{data.deck.decks.length > 1 ? " and its subdecks" : ""} back to what the author chose.
			Your Desired retention stays.
		</p>
		<form method="POST" action="?/restoreAuthorSettings" use:enhance class="restore-row">
			<button class="std-btn">Restore author's settings</button>
			{#if form?.restored}<span class="saved">Restored.</span>{/if}
		</form>
	</section>
	{/if}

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
</div>
</StandardLayout>

<style>
	/* as the profile's: a heading per topic, a line between; the settings'
	   sections are their component's */
	.sections > :global(section) {
		display: flex;
		flex-direction: column;
		align-items: start;
		gap: 8px;
		padding: 18px 0;
	}
	.sections > :global(section + section) {
		border-top: 1px solid rgba(0, 0, 0, 0.1);
	}
	.sections > :global(section:first-child) {
		padding-top: 0;
	}
	.sections > :global(section > h3) {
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
	.restore-row {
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
