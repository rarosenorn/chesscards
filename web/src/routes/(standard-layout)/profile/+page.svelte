<script>
	import { enhance } from "$app/forms"
	import { goto } from "$app/navigation"
	import { authClient } from "$lib/auth-client.js"
	import "cm-chessboard/assets/chessboard.css"
	import "$lib/board-themes.css"
	import { Chessboard } from "cm-chessboard/src/Chessboard.js"
	import { Markers } from "cm-chessboard/src/extensions/markers/Markers.js"
	import { PIECE_SETS, BOARD_THEMES, BOARD_TEXTURES, BORDER_TYPES, ANIMATION_DURATIONS, COORDINATE_STYLES, HIGHLIGHT_STYLES, boardStyleProps, hasBlackBorder } from "$lib/board-prefs.js"
	import { typedConfirmModal } from "$lib/modals.svelte.js"
	import { ROLLOVER_HOURS, DEFAULT_ROLLOVER_HOUR } from "$lib/rollover.js"
	import { DEFAULT_RETENTION, retentionFromPercent, percentText } from "$lib/retention.js"
	import RetentionIntervals from "$lib/components/RetentionIntervals.svelte"
	import TwoFactorSettings from "$lib/components/TwoFactorSettings.svelte"

	let { data, form } = $props();

	let displayName = $state(data.user.displayName ?? "");
	let prefs = $state({ ...data.boardPrefs });
	let rolloverHour = $state(data.rolloverHour ?? DEFAULT_ROLLOVER_HOUR);
	// typed in percents to one decimal; the intervals below follow it as it is typed
	let retentionPercent = $state(percentText(data.desiredRetention ?? DEFAULT_RETENTION));
	// a percent typed in full, "93" or "92.50", is shown as saved: "93.0", "92.5"
	const settleRetention = e => {
		const retention = retentionFromPercent(e.currentTarget.value);
		if (retention != null) retentionPercent = percentText(retention);
	};
	// 4 -> "4am", for the pills below
	const hourLabel = hour => `${hour}am`;

	const themeLabels = {
		"default": "Brown1",
		"chessboard-js": "Brown2",
		"chess-club": "Brown3",
		"wood": "Wood",
		"meadow": "Green1",
		"green": "Green2",
		"slate": "Blue1",
		"blue": "Blue2",
		"ocean": "Blue3",
		"lavender": "Purple",
		"black-and-white": "Grey and white",
		"olive": "Olive"
	};
	const pieceLabels = { "merida-alt": "Merida alt", merida: "Merida", standard: "Cburnett", mpchess: "mpchess", fantasy: "Fantasy" };
	// the piece picker shows each set's pieces, as Lichess's does: every sprite's
	// ids get the set's name in front, so the sets can share the page with each
	// other and with the board's own sprite
	const prefixIds = (set, sprite) => sprite
		.replace(/<\?xml[^>]*>|<!--[\s\S]*?-->/g, "")
		.replace(/\bid="([^"]+)"/g, `id="${set}-$1"`)
		.replace(/url\(#([^)]+)\)/g, `url(#${set}-$1)`)
		.replace(/href="#([^"]+)"/g, `href="#${set}-$1"`);
	const sprites = import.meta.glob("../../../../static/chessboard-assets/pieces/*.svg", { query: "?raw", import: "default", eager: true });
	const pickerSprites = PIECE_SETS.map(set => prefixIds(set, sprites[`../../../../static/chessboard-assets/pieces/${set}.svg`])).join("");
	const PICKER_PIECES = ["wr", "wn", "wb", "wq", "wk", "wp"];
	const coordinateLabels = { show: "Show", contrast: "High contrast", hide: "None" };
	const coordinates = $derived(!prefs.showCoordinates ? "hide" : prefs.contrastCoordinates ? "contrast" : "show");
	const highlightLabels = { never: "Never", open: "Where the board opens", every: "On every move" };
	const highlight = $derived(prefs.highlightLastMove === false ? "never" : prefs.highlightEveryMove ? "every" : "open");
	const borderLabels = { black: "Black", frame: "Frame", none: "None" };
	const animationLabels = { 300: "Normal", 150: "Fast", 0: "Off" };

	// a position with some development so the preview shows the pieces well
	const previewFen = "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 4 5";

	let previewElement = $state();

	// picking an animation speed is invisible on a still board: demo it by
	// hopping the knight out and back at the chosen speed. Reads previewBoard
	// at every step (not a captured instance): selection changes can rebuild
	// the board mid-demo and the demo must carry on on the new one.
	// The preview opens as a card's board does, on the last move's tint
	// (Black's Bc5) unless that is Never; the demo's moves are tinted only
	// with "On every move", as positions stepped to are on the cards.
	let previewBoard = null;
	const LAST_MOVE = { class: "marker-last-move", slice: "markerSquare" };
	const tintMove = (board, from, to) => {
		board.removeMarkers(LAST_MOVE);
		if (!from) return;
		board.addMarker(LAST_MOVE, from);
		board.addMarker(LAST_MOVE, to);
	};
	const demoAnimation = async () => {
		try {
			for (const [from, to, pause] of [["c3", "d5", 150], ["d5", "c3", 250]]) {
				await new Promise(resolve => setTimeout(resolve, pause));
				if (!previewBoard) return;
				if (prefs.highlightLastMove !== false && prefs.highlightEveryMove) tintMove(previewBoard, from, to);
				else tintMove(previewBoard);
				await previewBoard.movePiece(from, to, true);
			}
		} catch {
			// the board was rebuilt between steps; the next demo starts clean
		}
	};

	// every click on an animation pill requests a demo, re-clicks included; a
	// highlight pill shows only its tint, on the rebuilt board
	let demoRequest = $state(0);
	let playedDemoRequest = 0;

	// cm-chessboard can't restyle in place: rebuild the preview on every change
	// (boardStyleProps reads all prefs, so the effect tracks them)
	$effect(() => {
		void demoRequest;
		if (!previewElement) return;
		const board = new Chessboard(previewElement, {
			position: previewFen,
			assetsUrl: "/chessboard-assets/",
			// both sprite sets can be shown in one session
			assetsCache: false,
			style: boardStyleProps(prefs),
			extensions: [{ class: Markers, props: { autoMarkers: null } }]
		});
		if (prefs.highlightLastMove !== false) tintMove(board, "f8", "c5");
		previewBoard = board;
		if (demoRequest !== playedDemoRequest) {
			playedDemoRequest = demoRequest;
			demoAnimation();
		}
		return () => {
			if (previewBoard === board) previewBoard = null;
			board.destroy();
		};
	});

	// keep the bound state authoritative: a reset would visually deselect pills
	const keepState = () => async ({ update }) => update({ reset: false });

	const logout = async () => {
		await authClient.signOut();
		await goto("/login", { invalidateAll: true });
	}

	// deletion is double-confirmed: typed modal, then a link sent by email
	let deleteRequested = $state(false);
	const requestDelete = async () => {
		const confirmed = await typedConfirmModal({
			title: "Delete account",
			message: "Deleting your account deletes your decks, cards and review history."
				+ (data.hasPublished ? " Decks you published stay with those who have them, unpublished." : ""),
			requiredText: data.user.email,
			confirmLabel: "Delete account"
		});
		if (!confirmed) return;
		const { error } = await authClient.deleteUser({ callbackURL: "/" });
		deleteRequested = !error;
	}
</script>

<div class="container card-surface">
	<section>
		<h3><label for="display-name">Display name</label></h3>
		<form method="POST" action="?/name" class="name-row" use:enhance={keepState}>
			<input id="display-name" name="display-name" bind:value={displayName} maxlength="100" />
			<button class="std-btn">Change</button>
			{#if form?.saved === "name"}
				<span class="saved">Saved</span>
			{:else if form?.failed === "name"}
				<span class="error">{form.errors[0]}</span>
			{/if}
		</form>
	</section>
	<section>
		<h3>Board</h3>
		<div class="sprite-host" aria-hidden="true">{@html pickerSprites}</div>
		<form
			class="board-form"
			method="POST"
			action="?/board"
			use:enhance={keepState}
			onchange={e => e.currentTarget.requestSubmit()}
		>
			<div class="columns">
				<div class="preview-board" class:black-border={hasBlackBorder(prefs)} bind:this={previewElement}></div>
				<div class="fields">
					<!-- three columns: pieces, colors, and border over coordinates -->
					<div class="board-groups">
						<fieldset>
							<legend>Pieces</legend>
							<div class="piece-sets">
								{#each PIECE_SETS as set}
									<label class="piece-set" class:selected={prefs.pieceSet === set} data-tip={pieceLabels[set]}>
										<input type="radio" name="piece-set" value={set} bind:group={prefs.pieceSet} aria-label={pieceLabels[set]} />
										{#each PICKER_PIECES as piece}
											<svg viewBox="0 0 40 40" aria-hidden="true"><use href="#{set}-{piece}" /></svg>
										{/each}
									</label>
								{/each}
							</div>
						</fieldset>
						<fieldset>
							<legend>Colors</legend>
							<!-- each theme as a corner of its board, as chess.com shows them; the
							     squares take their colors from the theme's own CSS -->
							<div class="board-swatches">
								{#each BOARD_THEMES as theme}
									<label class="board-swatch" class:selected={prefs.boardTheme === theme} data-tip={themeLabels[theme]}>
										<input type="radio" name="board-theme" value={theme} bind:group={prefs.boardTheme} aria-label={themeLabels[theme]} />
										<svg viewBox="0 0 2 2" aria-hidden="true">
											{#if BOARD_TEXTURES[theme]}
												<image href="/chessboard-assets/boards/{BOARD_TEXTURES[theme]}" width="8" height="8" preserveAspectRatio="none" />
											{/if}
											<g class="cm-chessboard {theme}">
												<g class="board">
													<rect class="square white" x="0" y="0" width="1" height="1" />
													<rect class="square black" x="1" y="0" width="1" height="1" />
													<rect class="square black" x="0" y="1" width="1" height="1" />
													<rect class="square white" x="1" y="1" width="1" height="1" />
												</g>
											</g>
										</svg>
										{#if prefs.boardTheme === theme}
											<svg class="check" viewBox="0 0 20 20" aria-hidden="true">
												<circle cx="10" cy="10" r="10" />
												<path d="M5.5 10.5l3 3 6-7" />
											</svg>
										{/if}
									</label>
								{/each}
							</div>
						</fieldset>
						<div class="stacked">
							<fieldset>
								<legend>Border</legend>
								<div class="tiles">
									{#each BORDER_TYPES as border}
										<label class="tile" class:selected={prefs.borderType === border} data-tip={borderLabels[border]}>
											<input type="radio" name="border-type" value={border} bind:group={prefs.borderType} aria-label={borderLabels[border]} />
											{@render boardCorner(border, coordinates)}
										</label>
									{/each}
								</div>
							</fieldset>
							<fieldset>
								<legend>Coordinates</legend>
								<div class="tiles">
									{#each COORDINATE_STYLES as style}
										<label class="tile" class:selected={coordinates === style} data-tip={coordinateLabels[style]}>
											<input
												type="radio"
												name="coordinates"
												value={style}
												checked={coordinates === style}
												onchange={() => {
													prefs.showCoordinates = style !== "hide";
													prefs.contrastCoordinates = style === "contrast";
												}}
												aria-label={coordinateLabels[style]}
											/>
											{@render boardCorner(prefs.borderType, style)}
										</label>
									{/each}
								</div>
							</fieldset>
						</div>
					</div>
					<fieldset>
						<legend>Piece animation</legend>
						<div class="pills">
							{#each ANIMATION_DURATIONS as duration}
								<!-- onfocus: keyboard navigation (tab / arrow keys) demos too -->
								<label class="pill" class:selected={prefs.animationDuration === duration} onclick={() => demoRequest++}>
									<input
										type="radio"
										name="animation-duration"
										value={duration}
										bind:group={prefs.animationDuration}
										onfocus={() => demoRequest++}
									/>
									{animationLabels[duration]}
								</label>
							{/each}
						</div>
					</fieldset>
					<fieldset>
						<legend>Highlight last move</legend>
						<div class="pills">
							{#each HIGHLIGHT_STYLES as style}
								<label class="pill" class:selected={highlight === style}>
									<input
										type="radio"
										name="highlight"
										value={style}
										checked={highlight === style}
										onchange={() => {
											prefs.highlightLastMove = style !== "never";
											prefs.highlightEveryMove = style === "every";
										}}
									/>
									{highlightLabels[style]}
								</label>
							{/each}
						</div>
					</fieldset>
					{#if form?.failed === "board"}
						<p class="error">{form.errors[0]}</p>
					{/if}
				</div>
			</div>
		</form>
	</section>
	<section>
		<h3 id="new-day">A new day starts at</h3>
		<p class="section-note">
			A card scheduled a day or more ahead, or a learning step that
			would end past this hour, waits for this hour rather than for the
			time of day you last saw it. So studying past midnight is still
			the same day's session instead of two days' cards at once.
			Learning steps that end before it keep their exact times. Pick an
			hour you are reliably asleep at.
		</p>
		<form
			method="POST"
			action="?/rollover"
			use:enhance={keepState}
			onchange={e => e.currentTarget.requestSubmit()}
		>
			<div class="pills" role="radiogroup" aria-labelledby="new-day">
				{#each ROLLOVER_HOURS as hour}
					<label class="pill" class:selected={rolloverHour === hour}>
						<input type="radio" name="rollover-hour" value={hour} bind:group={rolloverHour} />
						{hourLabel(hour)}
					</label>
				{/each}
			</div>
		</form>
		{#if form?.failed === "rollover"}
			<p class="error">{form.errors[0]}</p>
		{/if}
	</section>
	<section>
		<h3 id="desired-retention">Desired retention</h3>
		<p class="section-note">
			How likely you are to remember a card when it comes back. 80 to 95% is
			considered reasonable. Higher means more reviews: 95% takes about 1.5 to 2×
			the reviews of 90%. A deck can have its own, in its Settings; the others use
			this one.
		</p>
		<form
			method="POST"
			action="?/retention"
			use:enhance={keepState}
			onchange={e => e.currentTarget.requestSubmit()}
		>
			<label class="percent">
				<input
					type="number"
					name="desired-retention"
					min="0.1"
					max="99.9"
					step="0.1"
					required
					value={retentionPercent}
					oninput={e => retentionPercent = e.currentTarget.value}
					onchange={settleRetention}
					aria-labelledby="desired-retention"
				/>%
			</label>
		</form>
		<RetentionIntervals retention={retentionFromPercent(retentionPercent)} weights={data.fsrsParameters} />
		{#if form?.failed === "retention"}
			<p class="error">{form.errors[0]}</p>
		{/if}
		<form method="POST" action="?/retentionEverywhere" use:enhance={keepState} class="follow-row">
			<button class="std-btn">Use for all decks</button>
			{#if form?.saved === "retentionEverywhere"}<span class="saved">Every deck uses this one now.</span>{/if}
		</form>
	</section>
	{#if data.twoFactor.required}
		<TwoFactorSettings enabled={data.twoFactor.enabled} verified={data.twoFactor.verified} />
	{/if}
	<section>
		<h3>Account</h3>
		<button class="quiet-btn" onclick={logout}>Log out</button>
	</section>
	<section class="danger-zone">
		<h3>Danger zone</h3>
		{#if deleteRequested}
			<p class="delete-note">Check your email for a link to confirm the deletion.</p>
		{:else}
			<button class="danger-btn" onclick={requestDelete}>Delete account</button>
		{/if}
	</section>
</div>

<!-- the top-left corner of a board, a8 to b7 and its border, drawn as cm-chessboard
     draws a board about the preview's size (40px squares, a frame 8/23 of a square), in the
     user's colors. The files are lettered along the bottom, so only the ranks show here. -->
{#snippet boardCorner(border, coords)}
	{@const S = 40}
	{@const frame = border === "frame"}
	{@const edge = frame ? 8 * S / 23 : border === "black" ? 2 : 0}
	{@const T = edge + 2 * S}
	{@const texture = BOARD_TEXTURES[prefs.boardTheme]}
	<svg
		viewBox="0 0 {T} {T}"
		class="cm-chessboard border-type-{frame ? 'frame' : 'none'} {prefs.boardTheme} {coords === 'contrast' ? 'contrast-coordinates' : ''}"
		aria-hidden="true"
	>
		<g class="board">
			<rect class="border" width={T} height={T} />
			{#if frame}
				<rect class="border-inner" x={edge} y={edge} width={8 * S} height={8 * S} style="stroke-width: 2.4px" />
			{/if}
			{#if texture}
				<image href="/chessboard-assets/boards/{texture}" x={edge} y={edge} width={8 * S} height={8 * S} preserveAspectRatio="none" />
			{/if}
			<rect class="square white" x={edge} y={edge} width={S} height={S} />
			<rect class="square black" x={edge + S} y={edge} width={S} height={S} />
			<rect class="square black" x={edge} y={edge + S} width={S} height={S} />
			<rect class="square white" x={edge + S} y={edge + S} width={S} height={S} />
			{#if border === "black"}
				<path d="M0 0H{T}V2H2V{T}H0Z" fill="#404040" />
			{/if}
		</g>
		{#if coords !== "hide"}
			<g class="coordinates">
				{#if frame}
					<text class="coordinate rank" x={edge / 3.7} y={edge + 25} style="font-size: 10px">8</text>
					<text class="coordinate rank" x={edge / 3.7} y={edge + S + 25} style="font-size: 10px">7</text>
				{:else}
					<text class="coordinate rank white" x={edge + 2} y={edge + 10} style="font-size: 10px">8</text>
					<text class="coordinate rank black" x={edge + 2} y={edge + S + 10} style="font-size: 10px">7</text>
				{/if}
			</g>
		{/if}
	</svg>
{/snippet}

<style>
	.container {
		margin-top: 34px;
		margin-bottom: 80px;
		padding: 24px 28px;
	}
	/* as the deck's Settings: a heading per topic, a line between; the
	   two-factor section is its component's */
	.container > :global(section) {
		display: flex;
		flex-direction: column;
		align-items: start;
		gap: 8px;
		padding: 18px 0;
	}
	.container > :global(section + section) {
		border-top: 1px solid rgba(0, 0, 0, 0.1);
	}
	.container > :global(section:first-child) {
		padding-top: 0;
	}
	.container > :global(section:last-child) {
		padding-bottom: 0;
	}
	.container :global(section > h3) {
		margin: 0;
		font-size: 1.05rem;
		color: black;
	}
	h3 label {
		cursor: inherit;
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
	.board-form {
		align-self: stretch;
	}
	.name-row {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.name-row input {
		border: 1px solid lightgrey;
		border-bottom: 1px solid darkgrey;
		border-radius: 4px;
		padding: 6px 8px;
		width: 260px;
	}
	/* the preview centered above the options, at 77% of the size a card gives
	   a lone board */
	.columns {
		display: flex;
		flex-direction: column;
		gap: 24px;
	}
	.fields {
		display: flex;
		flex-direction: column;
		gap: 18px;
		min-width: 0;
	}
	fieldset {
		border: none;
		padding: 0;
		margin: 0;
	}

	/* group labels start where the first pill's left rounding ends, so the
	   label text lines up with the pills' visual body */
	legend {
		padding: 0;
		margin-bottom: 6px;
		margin-left: 6px;
		font-size: 0.95rem;
		color: rgba(0, 0, 0, 0.75);
	}
	.pills {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	/* the hidden sprites the piece picker's <use> elements point into; not
	   display: none, which would stop the Merida pieces' shading rendering */
	.sprite-host {
		position: absolute;
		width: 0;
		height: 0;
		overflow: hidden;
	}
	.piece-sets {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.piece-set {
		display: flex;
		padding: 2px 8px;
		border: 3px solid transparent;
		border-radius: 8px;
		cursor: pointer;
	}
	.piece-set svg {
		flex: 1 1 0;
		min-width: 0;
		aspect-ratio: 1;
	}
	.piece-set:hover {
		background-color: gainsboro;
	}
	.piece-set.selected {
		border-color: var(--accent);
		background-color: var(--accent-subtle);
	}
	.board-groups {
		display: grid;
		/* the pieces and colors share what the corners leave, and grow to fill it */
		grid-template-columns: 5fr 3fr auto;
		gap: 24px;
	}
	.stacked {
		display: flex;
		flex-direction: column;
		gap: 18px;
	}
	@media (max-width: 800px) {
		.board-groups {
			grid-template-columns: min(100%, 360px);
		}
	}
	/* three columns, four rows */
	.board-swatches {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 6px;
	}
	/* a faint edge by default, so a white square doesn't melt into the page */
	/* the ring is opaque and fills the tile too, so the picture's
	   corners blend into the ring rather than into the white page behind.
	   Nothing is clipped at the ring's inner rounding: the picture is drawn
	   whole, its square corners over the ring, so a board's own border shows
	   all the way round */
	.board-swatch,
	.tile {
		--ring: #ebebeb;
		background-color: var(--ring);
	}
	.board-swatch:hover,
	.tile:hover {
		--ring: #bfbfbf;
	}
	.board-swatch.selected,
	.tile.selected {
		--ring: var(--accent);
	}
	.board-swatch {
		position: relative;
		aspect-ratio: 1;
		border: 3px solid var(--ring);
		border-radius: 6px;
		cursor: pointer;
	}
	.board-swatch > svg:first-of-type {
		display: block;
		width: 100%;
		height: 100%;
	}
	.check {
		position: absolute;
		top: 50%;
		left: 50%;
		width: 20px;
		height: 20px;
		transform: translate(-50%, -50%);
	}
	.check circle {
		fill: var(--accent);
	}
	.check path {
		fill: none;
		stroke: white;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.tiles {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.tile {
		position: relative;
		width: 84px;
		height: 84px;
		border: 3px solid var(--ring);
		border-radius: 6px;
		cursor: pointer;
	}
	.tile > svg {
		display: block;
		width: 100%;
		height: 100%;
	}
	/* the last move's two squares, as on the cards (Chessboard.svelte) */
	.preview-board :global(.cm-chessboard .markers .marker.marker-last-move) {
		fill: rgb(155, 199, 0);
		opacity: 0.41;
	}
	.piece-set input,
	.board-swatch input,
	.tile input {
		position: absolute;
		opacity: 0;
		width: 0;
		height: 0;
	}
	.piece-set:has(input:focus-visible),
	.board-swatch:has(input:focus-visible),
	.tile:has(input:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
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
	/* top flush with the Pieces legend across from it */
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
	/* square before the board is drawn: it is rebuilt on every change, and
	   empty for that moment it would take the page's height, and its
	   scroll, with it */
	/* a whole number of pixels wide, so the board drawn in it fills it exactly */
	.preview-board {
		width: min(round(down, var(--solo-board-size) * 0.77, 1px), 100%);
		aspect-ratio: 1;
		align-self: center;
	}
	/* the black border on the board's own box, as on the cards, so it hugs the
	   board evenly; dark behind it too: where the board lands a pixel off the
	   border (Firefox, at some page heights) the seam is border, not page */
	.preview-board.black-border > :global(div) {
		/* inside the width cm-chessboard gives it, so it stays in the preview's square */
		box-sizing: border-box;
		border: 2px solid #404040;
		background-color: #404040;
		border-radius: 2px;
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
	.error {
		color: #c00;
		font-size: 0.9rem;
		margin: 0;
	}
	.danger-btn {
		padding: 7px 16px;
		border-radius: 5px;
		background-color: transparent;
		border: 1px solid #c62828;
		color: #c62828;
		cursor: pointer;
	}
	.danger-btn:hover {
		background-color: #c62828;
		color: white;
	}
	.delete-note {
		margin: 0;
		font-size: 0.9rem;
		color: rgba(0, 0, 0, 0.65);
	}
	.quiet-btn {
		padding: 7px 16px;
		border-radius: 5px;
		background-color: transparent;
		border: 1px solid rgba(0, 0, 0, 0.25);
		color: rgba(0, 0, 0, 0.7);
		cursor: pointer;
	}
	.quiet-btn:hover {
		border-color: rgba(0, 0, 0, 0.5);
		color: black;
	}
</style>
