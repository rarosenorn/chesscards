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

	// a click closes the popup only when it was pressed on the backdrop too,
	// not when a drag begun inside (the scrollbar's, a selection) ends there
	let pressedOnBackdrop = false;
	const handleBackdropPress = e => {
		pressedOnBackdrop = e.target === dialogElement;
	}
	const handleBackdropClick = e => {
		if (e.target === dialogElement && pressedOnBackdrop) settleModal(false);
	}

	// A tall popup draws its own scrollbar: the system's may hide until
	// scrolled (overlay scrollbars), and this one shows all the while there
	// is more than fits. thumb: its { top, height } in px, or null.
	const INSET = 4;
	let bodyElement = $state();
	let trackElement = $state();
	let thumb = $state(null);

	const measure = () => {
		if (!bodyElement) return;
		const { scrollTop, scrollHeight, clientHeight } = bodyElement;
		const hidden = scrollHeight - clientHeight;
		if (hidden < 1) {
			thumb = null;
			return;
		}
		const track = clientHeight - 2 * INSET;
		const height = Math.max(32, track * clientHeight / scrollHeight);
		thumb = { height, top: (track - height) * Math.min(1, scrollTop / hidden) };
	}

	// the list's length changes as it is used (a tree opening and closing),
	// and the popup's height with the window
	$effect(() => {
		if (!bodyElement || !modal?.tall) return;
		measure();
		const resizes = new ResizeObserver(measure);
		resizes.observe(bodyElement);
		const changes = new MutationObserver(measure);
		changes.observe(bodyElement, { childList: true, subtree: true, characterData: true });
		return () => {
			resizes.disconnect();
			changes.disconnect();
		};
	});

	const dragThumb = event => {
		event.preventDefault();
		const body = bodyElement;
		const startY = event.clientY;
		const startTop = body.scrollTop;
		const room = Math.max(1, body.clientHeight - 2 * INSET - thumb.height);
		const perPixel = (body.scrollHeight - body.clientHeight) / room;
		const move = e => {
			body.scrollTop = startTop + (e.clientY - startY) * perPixel;
		};
		const stop = () => {
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", stop);
			window.removeEventListener("pointercancel", stop);
		};
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", stop);
		window.addEventListener("pointercancel", stop);
	}

	// a press on the track above or below the thumb pages that way
	const pageTowards = event => {
		if (event.target !== trackElement) return;
		event.preventDefault();
		const y = event.clientY - trackElement.getBoundingClientRect().top;
		const page = bodyElement.clientHeight * 0.9;
		if (y < thumb.top) bodyElement.scrollTop -= page;
		else if (y > thumb.top + thumb.height) bodyElement.scrollTop += page;
	}

	// the wheel over the scrollbar scrolls the list under it
	const wheelOnTrack = event => {
		const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? bodyElement.clientHeight : 1;
		bodyElement.scrollTop += event.deltaY * unit;
	}

	const confirmDisabled = $derived(modal?.kind === "typed" && typed !== modal.requiredText);
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -- backdrop dismissal; Esc already closes via the dialog itself -->
<dialog bind:this={dialogElement} class:tall={modal?.tall} style:width={modal?.width ? `${modal.width}px` : undefined} onclose={handleClose} onpointerdown={handleBackdropPress} onclick={handleBackdropClick}>
	{#if modal}
		<div class="modal-content">
			<div class="head">
				<h2>{modal.title}</h2>
				<button class="close" aria-label="Close" onclick={() => settleModal(false)}>
					<svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><path d="M1 1l8 8M9 1L1 9" stroke="currentColor" stroke-width="1.6" /></svg>
				</button>
			</div>
			{#if modal.message || modal.body || modal.kind === "typed"}
				<div class="pane">
				<div class="body" bind:this={bodyElement} onscroll={modal.tall ? measure : undefined}>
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
				{#if modal.tall && thumb}
					<!-- the list scrolls by wheel and keys as ever; this only shows and drags it -->
					<div class="track" aria-hidden="true" bind:this={trackElement} onpointerdown={pageTowards} onwheel={wheelOnTrack}>
						<!-- svelte-ignore a11y_no_static_element_interactions -- hidden from assistive tech, as the track is; the list scrolls by keys -->
						<div class="thumb" style:top="{thumb.top}px" style:height="{thumb.height}px" onpointerdown={dragThumb}></div>
					</div>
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
	.pane {
		position: relative;
	}
	dialog.tall .pane {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	dialog.tall .body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		scrollbar-width: none;
	}
	dialog.tall .body::-webkit-scrollbar {
		display: none;
	}
	/* the popup's own scrollbar, in the padding at the list's right */
	.track {
		position: absolute;
		top: 4px;
		bottom: 4px;
		right: 4px;
		width: 10px;
		border-radius: 5px;
		background-color: #ececec;
		user-select: none;
		touch-action: none;
	}
	.thumb {
		position: absolute;
		left: 0;
		right: 0;
		border-radius: 5px;
		background-color: #a8a8a8;
	}
	.thumb:hover {
		background-color: #8c8c8c;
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
		height: 28px;
		padding: 0 14px;
		border: 1px solid #d0d0d0;
		border-radius: 4px;
		background-color: white;
		font: inherit;
		font-size: 0.875rem;
		color: #333;
		cursor: pointer;
	}
	.actions button:hover:enabled {
		background-color: var(--accent-subtle);
	}
	.actions button:active:enabled {
		background-color: var(--accent-subtle-strong);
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
