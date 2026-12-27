<script>
	import { modalState, settleModal } from "$lib/modals.svelte.js"
	import ScrollArea from "$lib/components/ScrollArea.svelte";

	let dialogElement = $state();
	let typed = $state("");

	const modal = $derived(modalState.current);

	// native <dialog> provides the focus trap, Esc handling and backdrop
	$effect(() => {
		if (!dialogElement) return;
		if (modal) {
			typed = "";
			dialogElement.showModal();
			// a linked title would take the focus, and Enter with it; a notice
			// has only its OK to press
			if (modal.titleHref || modal.kind === "notice") dialogElement.querySelector(".body input:checked, .default")?.focus();
		} else if (dialogElement.open) {
			dialogElement.close();
		}
	});

	// fires on Esc and dialogElement.close(); only the former still has a modal
	const handleClose = () => {
		if (modalState.current) settleModal(false);
	}

	// a click closes the popup only when it was pressed on the backdrop too,
	// not when a drag begun inside (the scrollbar's, a selection) ends there
	let pressedOnBackdrop = false;
	const handleBackdropPress = e => {
		pressedOnBackdrop = e.target === dialogElement;
	}
	const handleBackdropClick = e => {
		if (e.target === dialogElement && pressedOnBackdrop) settleModal(false);
	}

	const confirmDisabled = $derived(modal?.kind === "typed" && typed !== modal.requiredText);
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -- backdrop dismissal; Esc already closes via the dialog itself -->
<dialog bind:this={dialogElement} class:tall={modal?.tall} style:width={modal?.width ? `${modal.width}px` : undefined} onclose={handleClose} onpointerdown={handleBackdropPress} onclick={handleBackdropClick}>
	{#if modal}
		<div class="modal-content">
			<div class="head">
				<h2>{#if modal.titleHref}<a href={modal.titleHref} target="_blank">{modal.title}</a>{:else}{modal.title}{/if}</h2>
				<button class="close" aria-label="Close" onclick={() => settleModal(false)}>
					<svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><path d="M1 1l8 8M9 1L1 9" stroke="currentColor" stroke-width="1.6" /></svg>
				</button>
			</div>
			{#if modal.message || modal.body || modal.kind === "typed"}
				<div class="pane">
				<ScrollArea>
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
				</ScrollArea>
				</div>
			{/if}
			<div class="actions">
				{#if modal.kind !== "notice"}
					<button onclick={() => settleModal(false)}>{modal.cancelLabel}</button>
				{/if}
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
		border: 1px solid #d4d4d4;
		border-radius: 6px;
		box-shadow: rgba(0, 0, 0, 0.14) 0 10px 32px;
		padding: 0;
		width: 420px;
		max-width: calc(100vw - 40px);
		background-color: #fbfbfb;
		color: #333;
	}
	dialog::backdrop {
		background-color: rgba(0, 0, 0, 0.4);
	}
	.modal-content {
		display: flex;
		flex-direction: column;
	}
	/* a tall one: 70% of the window whatever it holds, only its body
	   scrolling */
	dialog.tall {
		height: 70vh;
	}
	dialog.tall .modal-content {
		height: 100%;
	}
	dialog.tall .pane {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.head {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 9px 8px 9px 16px;
		border-bottom: 1px solid #ececec;
	}
	h2 {
		flex: 1;
		margin: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.95rem;
		font-weight: 600;
		color: #333;
	}
	h2 a {
		color: inherit;
		text-decoration-thickness: 1px;
		text-underline-offset: 3px;
	}
	h2 a:hover {
		color: var(--accent);
	}
	.close {
		flex: none;
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		padding: 0;
		border: none;
		border-radius: 4px;
		background: none;
		color: #777;
		cursor: pointer;
	}
	.close:hover,
	.close:focus-visible {
		background-color: var(--accent-subtle);
		color: #000;
		outline: none;
	}
	.close svg {
		display: block;
	}
	.body {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 18px 16px;
	}
	.message {
		margin: 0;
		font-size: 0.95rem;
		color: #333;
		line-height: 1.45;
	}
	.typed-label {
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: 0.9rem;
		color: #333;
	}
	.typed-label input {
		border: 1px solid #d0d0d0;
		border-radius: 4px;
		background-color: white;
		padding: 6px 8px;
		font-size: 1rem;
	}
	.typed-label input:focus {
		border-color: var(--accent);
		outline: 1px solid var(--accent);
		outline-offset: 0;
	}
	.actions {
		display: flex;
		justify-content: end;
		gap: 8px;
		padding: 12px 16px;
		border-top: 1px solid #ececec;
	}
	.actions button {
		min-width: 84px;
		height: 32px;
		padding: 0 14px;
		border: 1px solid #d0d0d0;
		border-radius: 6px;
		background-color: white;
		font: inherit;
		font-size: 0.875rem;
		font-weight: 500;
		color: #333;
		cursor: pointer;
	}
	.actions button:hover:enabled {
		background-color: var(--accent-subtle);
	}
	.actions button:active:enabled {
		background-color: var(--accent-subtle-strong);
	}
	.actions button:disabled {
		opacity: 0.5;
		cursor: default;
	}
</style>
