<script>
	// The row that closes a study card: the deck's counts in the corner, the
	// buttons centred, and Hide / Edit under them once the card is turned.
	// Study passes its own; Add cards' preview passes a stand-in, `mock`, so
	// its card is the study card to the pixel: there a button with no onclick
	// is for show and answers nothing.
	// `buttons`: [{ label, due, title, onclick }], `due` null for a button
	// with no wait to show. `side`: [{ label, title, onclick }].
	// `counts`: { new, learn, review }, `current` the queue the card came from;
	// `cram`: { at, total } in place of the counts; `ladder`: { rung, steps }.
	let { buttons, side = [], counts = null, current = null, cram = null, ladder = null, mock = false } = $props();
</script>

<div class="card-actions">
	<!-- Anki's counts, in Anki's colours: what is still waiting in this
	     deck, kept out of the centred button row's way -->
	<!-- Written without whitespace between the spans: a newline here is a
	     space in the rendered line, and the gap is the plus's own margin.
	     The hair spaces inside each count are what widen its underline —
	     chrome draws the rule across the text, so padding cannot. -->
	{#if ladder}
		<!-- the puzzle's ladder, in the corner the counts leave free: a step
		     for each wait, filled as far as the card has climbed -->
		<span class="ladder" role="img" aria-label="Climbed {ladder.rung} of {ladder.steps} steps">
			{#each { length: ladder.steps } as _, step}
				<span class="step" class:climbed={step < ladder.rung} style:height="{5 + step * 3}px"></span>
			{/each}
		</span>
	{/if}
	{#if cram}
		<!-- the card on screen as "card y of x": one more than the cards
		     done with, so the first is 1 and the last is x -->
		<p class="deck-counts cram">Cram session: <span class="review">{cram.at}</span>/{cram.total}</p>
	{:else if counts}
	<p class="deck-counts"><span class="count new" class:current={current === "new"}><span class="hair">{" "}</span>{counts.new}<span class="hair">{" "}</span></span><span class="plus">+</span><span class="count learn" class:current={current === "learn"}><span class="hair">{" "}</span>{counts.learn}<span class="hair">{" "}</span></span><span class="plus">+</span><span class="count review" class:current={current === "review"}><span class="hair">{" "}</span>{counts.review}<span class="hair">{" "}</span></span></p>
	{/if}
	<div class="flashcard-btn-row">
		<!-- a button with no wait carries a label all the same, so the row is
		     the height it will be after the reveal: the card must not resize
		     under the pointer when the answer comes in. The label is a
		     spacer, hence aria-hidden. -->
		{#each buttons as button (button.label)}
			<div class="eval-btn">
				{#if button.due == null}
					<p aria-hidden="true">&nbsp;</p>
				{:else}
					<p>{button.due}</p>
				{/if}
				<button class="std-btn" onclick={button.onclick} title={button.title} inert={mock && !button.onclick}>{button.label}</button>
			</div>
		{/each}
	</div>
	{#if side.length > 0}
		<div class="side-actions">
			{#each side as button (button.label)}
				<button class="std-btn" onclick={button.onclick} title={button.title} inert={mock && !button.onclick}>{button.label}</button>
			{/each}
		</div>
	{/if}
</div>

<style>
	/* The controls close the card, one centred row on one 20px rhythm. The
	   auto margin drops the row to the card's floor — on a card shorter than
	   the minimum height the slack belongs above the buttons, not below them
	   — and the padding holds their distance from the content once the card
	   is full. Bottom-aligned, since the due-time labels sit above the
	   rating buttons. */
	.card-actions {
		position: relative;
		align-self: stretch;
		margin-top: auto;
		padding-top: 14px;
		display: flex;
		justify-content: center;
		align-items: flex-end;
		gap: 20px;
	}
	/* the counts hang in the row's bottom-right corner without displacing the
	   buttons, which stay centred on the card */
	.deck-counts {
		position: absolute;
		right: 0;
		/* the button's own padding and border, so the numbers sit on the same
		   line as the words in the row rather than on the row's box edge */
		bottom: 5px;
		/* not a flex row: a flex item is blockified, and an underline only
		   runs under an INLINE box's padding — which is what widens the rule
		   under the current count past its digit */
		white-space: nowrap;
		font-size: 0.9rem;
		font-weight: 500;
	}
	/* a cram session's own count, where the deck's three stand: plain, since
	   it is one number and not three queues */
	.deck-counts.cram {
		color: rgba(0, 0, 0, 0.6);
	}
	/* anki's deck browser colours: blue for new, rust for what is being
	   learned, green for the reviews coming round. A zero keeps its colour
	   here — the three are read as one running total, and a grey gap in the
	   middle of it breaks the line up */
	.deck-counts .new {
		color: #00a;
	}
	.deck-counts .learn {
		color: #c35617;
	}
	.deck-counts .review {
		color: #070;
	}
	/* the hair space that widens the underline, shrunk a touch further: the
	   space scales with its own font size, so this is the fine adjustment */
	.deck-counts .hair {
		font-size: 0.4em;
	}
	.deck-counts .plus {
		color: black;
		font-weight: 400;
		margin-inline: 1px;
	}
	/* which of the three the card on screen came from — underlined in its own
	   colour, as anki marks the queue it is drawing from */
	.deck-counts .current {
		text-decoration: underline;
		text-underline-offset: 1px;
	}
	/* the counts' mirror in the bottom-left corner, standing on the line the
	   button words stand on */
	.ladder {
		position: absolute;
		left: 0;
		bottom: 9px;
		display: flex;
		align-items: flex-end;
		gap: 2px;
	}
	.ladder .step {
		width: 7px;
		border-radius: 1px;
		background-color: rgba(0, 0, 0, 0.14);
	}
	/* the green of the reviews coming round: a climbed step is one earned */
	.ladder .climbed {
		background-color: #070;
	}
	.side-actions {
		display: flex;
		gap: 20px;
	}
	.flashcard-btn-row {
		display: flex;
		flex-direction: row;
		justify-content: center;
		align-items: flex-end;
		gap: 20px;
	}
	.flashcard-btn-row p {
		text-align: center;
		margin-bottom: 3px;
		font-size: 0.9rem;
		font-weight: 350;
	}
	.std-btn {
		padding: 4px 8px;
	}
</style>
