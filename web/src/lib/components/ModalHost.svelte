<script>
	import { modalState, settleModal } from "$lib/modals.svelte.js"

	let dialogElement = $state();
	let typed = $state("");

	const modal = $derived(modalState.current);

	// native <dialog> provides the focus trap, Esc handling and backdrop
	$effect(() => {
		if (!dialogElement) return;
		if (modal) {
			typed = "";
			dialogElement.showModal();
		} else if (dialogElement.open) {
			dialogElement.close();
		}
	});

	// fires on Esc and dialogElement.close(); only the former still has a modal
	const handleClose = () => {
		if (modalState.current) settleModal(false);
	}

	const handleBackdropClick = e => {
		if (e.target === dialogElement) settleModal(false);
	}

	const confirmDisabled = $derived(modal?.kind === "typed" && typed !== modal.requiredText);
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -- backdrop dismissal; Esc already closes via the dialog itself -->
<dialog bind:this={dialogElement} style:width={modal?.width ? `${modal.width}px` : undefined} onclose={handleClose} onclick={handleBackdropClick}>
	{#if modal}
		<div class="modal-content">
			<div class="head">
				<h2>{modal.title}</h2>
				<button class="close" aria-label="Close" onclick={() => settleModal(false)}>
					<svg viewBox="0 0 9 9" width="9" height="9" aria-hidden="true"><path d="M1 1l7 7M8 1L1 8" stroke="currentColor" stroke-width="1.6" /></svg>
				</button>
			</div>
			{#if modal.message || modal.body || modal.kind === "typed"}
				<div class="body">
					{#if modal.message}
						<p class="message">{modal.message}</p>
					{/if}
					{#if modal.body}
						{@render modal.body()}
					{/if}
					{#if modal.kind === "typed"}
						<label class="typed-label">
							<span>Type <strong>{modal.requiredText}</strong> to confirm</span>
							<!-- svelte-ignore a11y_autofocus -->
							<input bind:value={typed} autofocus autocomplete="off" spellcheck="false" />
						</label>
					{/if}
				</div>
			{/if}
			<div class="actions">
				<button onclick={() => settleModal(false)}>{modal.cancelLabel}</button>
				<button
					class="default"
					disabled={confirmDisabled}
					onclick={() => settleModal(true)}
				>
					{modal.confirmLabel}
				</button>
			</div>
		</div>
	{/if}
</dialog>

<style>
	dialog {
		/* the app's css reset zeroes margins; restore the UA's auto-centering */
		margin: auto;
		border: 1px solid #2f5f8a;
		border-radius: 0;
		box-shadow: rgba(0, 0, 0, 0.35) 2px 2px 6px;
		padding: 0;
		width: 420px;
		max-width: calc(100vw - 40px);
		background-color: #f0f0f0;
	}
	dialog::backdrop {
		background-color: rgba(0, 0, 0, 0.4);
	}
	.modal-content {
		display: flex;
		flex-direction: column;
	}
	.head {
		display: flex;
		align-items: center;
		gap: 12px;
		height: 30px;
		padding: 0 4px 0 10px;
		background: linear-gradient(#5d97c6, #3c6f9b);
		border-bottom: 1px solid #2f5f8a;
	}
	h2 {
		flex: 1;
		margin: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.9rem;
		font-weight: 600;
		color: white;
	}
	.close {
		flex: none;
		display: grid;
		place-items: center;
		width: 21px;
		height: 19px;
		padding: 0;
		border: 1px solid #23496b;
		border-radius: 0;
		background: linear-gradient(#fafafa, #d9d9d9);
		box-shadow: inset 1px 1px 0 #fff;
		color: #000;
		cursor: pointer;
	}
	.close:hover {
		background: linear-gradient(#ffffff, #e6e6e6);
	}
	.close:active {
		background: #cfcfcf;
		box-shadow: none;
	}
	.close svg {
		display: block;
	}
	.body {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 16px 16px 14px;
	}
	.message {
		margin: 0;
		font-size: 0.95rem;
		color: rgba(0, 0, 0, 0.8);
		line-height: 1.45;
	}
	.typed-label {
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: 0.9rem;
		color: rgba(0, 0, 0, 0.75);
	}
	.typed-label input {
		border: 1px solid #7a7a7a;
		border-radius: 0;
		background-color: white;
		padding: 6px 8px;
		font-size: 1rem;
	}
	.typed-label input:focus {
		outline: 1px solid var(--accent);
		outline-offset: 0;
	}
	.actions {
		display: flex;
		justify-content: end;
		gap: 8px;
		padding: 0 16px 14px;
	}
	.head + .actions {
		padding-top: 14px;
	}
	.actions button {
		min-width: 86px;
		height: 28px;
		padding: 0 14px;
		border: 1px solid #9a9a9a;
		border-bottom-color: #7a7a7a;
		border-radius: 0;
		background: linear-gradient(#ffffff, #e6e6e6);
		font: inherit;
		font-size: 0.9rem;
		color: #000;
		cursor: pointer;
	}
	.actions button:hover:enabled {
		background: linear-gradient(#ffffff, #eaf2f9);
	}
	.actions button:active:enabled {
		background: #e3e3e3;
	}
	.actions button.default {
		border-color: var(--accent);
		box-shadow: inset 0 0 0 1px var(--accent);
	}
	.actions button:disabled {
		opacity: 0.5;
		cursor: default;
	}
</style>
