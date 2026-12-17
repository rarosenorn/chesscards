<script>
	// A box that scrolls inside, with a scrollbar the app draws itself,
	// shown all the while there is more than fits: the system's may hide
	// until scrolled (overlay scrollbars). The parent's own box around it
	// sizes it, as a flex column with a height or a max-height. The content
	// scrolls by wheel, keys and touch as ever; the bar is dragged, or
	// pressed above or below its thumb to page.
	// element: the scrolling box, for what scrolls it from outside.
	// style, attachments and the rest given go on the scrolling box.
	let { children, element = $bindable(), onscroll, ...rest } = $props();

	const INSET = 4;
	let trackElement = $state();
	// the thumb's { top, height } in px, or null when it all fits
	let thumb = $state(null);

	const measure = () => {
		if (!element) return;
		const { scrollTop, scrollHeight, clientHeight } = element;
		const hidden = scrollHeight - clientHeight;
		if (hidden < 1) {
			thumb = null;
			return;
		}
		const track = clientHeight - 2 * INSET;
		const height = Math.max(32, track * clientHeight / scrollHeight);
		thumb = { height, top: (track - height) * Math.min(1, scrollTop / hidden) };
	}

	// what is inside changes as it is used (rows added, a tree opened), and
	// the box with the window: measured once a frame however much changed
	let frame = null;
	const remeasure = () => {
		frame ??= requestAnimationFrame(() => {
			frame = null;
			measure();
		});
	}
	$effect(() => {
		if (!element) return;
		measure();
		const resizes = new ResizeObserver(remeasure);
		resizes.observe(element);
		const changes = new MutationObserver(remeasure);
		changes.observe(element, { childList: true, subtree: true, characterData: true, attributes: true });
		return () => {
			resizes.disconnect();
			changes.disconnect();
			if (frame) cancelAnimationFrame(frame);
			frame = null;
		};
	});

	const dragThumb = event => {
		event.preventDefault();
		const box = element;
		const startY = event.clientY;
		const startTop = box.scrollTop;
		const room = Math.max(1, box.clientHeight - 2 * INSET - thumb.height);
		const perPixel = (box.scrollHeight - box.clientHeight) / room;
		const move = e => {
			box.scrollTop = startTop + (e.clientY - startY) * perPixel;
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

	const pageTowards = event => {
		if (event.target !== trackElement) return;
		event.preventDefault();
		const y = event.clientY - trackElement.getBoundingClientRect().top;
		const page = element.clientHeight * 0.9;
		if (y < thumb.top) element.scrollTop -= page;
		else if (y > thumb.top + thumb.height) element.scrollTop += page;
	}

	// the wheel over the bar scrolls the box under it
	const wheelOnTrack = event => {
		const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1;
		element.scrollTop += event.deltaY * unit;
	}
</script>

<div class="scroll-area">
	<div {...rest} class="scroller" bind:this={element} onscroll={event => { measure(); onscroll?.(event) }}>
		{@render children?.()}
	</div>
	{#if thumb}
		<!-- the box scrolls by wheel and keys as ever; this only shows and drags it -->
		<div class="track" aria-hidden="true" bind:this={trackElement} onpointerdown={pageTowards} onwheel={wheelOnTrack}>
			<!-- svelte-ignore a11y_no_static_element_interactions -- hidden from assistive tech, as the track is -->
			<div class="thumb" style:top="{thumb.top}px" style:height="{thumb.height}px" onpointerdown={dragThumb}></div>
		</div>
	{/if}
</div>

<style>
	.scroll-area {
		position: relative;
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.scroller {
		flex: 1 1 auto;
		min-height: 0;
		overflow-x: hidden;
		overflow-y: auto;
		scrollbar-width: none;
	}
	.scroller::-webkit-scrollbar {
		display: none;
	}
	.track {
		position: absolute;
		top: 4px;
		bottom: 4px;
		right: 5px;
		width: 7px;
		border-radius: 4px;
		background-color: #ececec;
		user-select: none;
		touch-action: none;
	}
	.thumb {
		position: absolute;
		left: 0;
		right: 0;
		border-radius: 4px;
		background-color: #a8a8a8;
	}
	.thumb:hover {
		background-color: #8c8c8c;
	}
</style>
