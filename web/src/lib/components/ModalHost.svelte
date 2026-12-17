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
				<button class="std-btn" onclick={() => settleModal(false)}>{modal.cancelLabel}</button>
				<button
					class="confirm-btn"
					class:danger={modal.danger}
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
	/* framed as the side menus' box is (SideMenu.svelte): square, a grey
	   line round it, a grey title strip */
	dialog {
		/* the app's css reset zeroes margins; restore the UA's auto-centering */
		margin: auto;
		border: 1px solid #c8c8c8;
		border-radius: 0;
		box-shadow: 0 8px 30px rgba(0, 0, 0, 0.2);
		padding: 0;
		width: 420px;
		max-width: calc(100vw - 40px);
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
		justify-content: space-between;
		gap: 12px;
		padding: 5px 5px 5px 14px;
		background-color: #e4e4e4;
		border-bottom: 1px solid #c8c8c8;
	}
	h2 {
		margin: 0;
		font-size: 0.95rem;
		font-weight: 600;
		color: #333;
	}
	.close {
		flex: none;
		width: 24px;
		height: 24px;
		display: grid;
		place-items: center;
		padding: 0;
		border: none;
		background: none;
		color: rgba(0, 0, 0, 0.55);
		cursor: pointer;
	}
	.close:hover {
		color: black;
		background-color: rgba(0, 0, 0, 0.08);
	}
	.close svg {
		display: block;
	}
	.body {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 18px 20px;
	}
	.message {
		margin: 0;
		font-size: 0.95rem;
		color: rgba(0, 0, 0, 0.75);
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
		border: 1px solid rgba(0, 0, 0, 0.25);
		border-radius: 6px;
		padding: 8px 10px;
		font-size: 1rem;
	}
	.typed-label input:focus {
		outline: 2px solid var(--accent);
		outline-offset: -1px;
	}
	.actions {
		display: flex;
		justify-content: end;
		gap: 8px;
		padding: 12px 20px;
		background-color: #fafafa;
		border-top: 1px solid #e4e4e4;
	}
	.confirm-btn {
		border: 1px solid var(--accent);
		border-radius: 5px;
		background-color: var(--accent);
		color: var(--accent-text);
		padding: 6px 16px;
		cursor: pointer;
	}
	.confirm-btn:hover:enabled {
		background-color: var(--accent-hover);
		border-color: var(--accent-hover);
	}
	.confirm-btn.danger {
		background-color: #c62828;
		border-color: #c62828;
	}
	.confirm-btn.danger:hover:enabled {
		background-color: #a31f1f;
		border-color: #a31f1f;
	}
	.confirm-btn:disabled {
		opacity: 0.5;
		cursor: default;
	}
</style>
