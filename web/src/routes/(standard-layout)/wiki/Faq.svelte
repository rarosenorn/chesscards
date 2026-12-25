<script>
	import { page } from "$app/state"
</script>

<dl>
	<dt>How do I contact you?</dt>
	<dd>
		Email <a href="mailto:{page.data.supportEmail}">{page.data.supportEmail}</a> about anything:
		questions, bugs, ideas, refunds or selling your own decks.
	</dd>

	<dt>Can I get a refund?</dt>
	<dd>
		Yes. Within 30 days of buying a deck, email {page.data.supportEmail} and we refund you in
		full, no questions asked. This also covers your 14-day right of withdrawal under EU law.
		It applies once per deck; a refunded deck leaves My flashcards and your review of it is
		removed. See the <a href="/terms">terms of sale</a>.
	</dd>

	<dt>Who made the chess pieces?</dt>
	<dd>
		The Merida pieces are by Armando Hernandez Marroquin, the Cburnett ones by Colin M.L.
		Burnett, mpchess by Maxime Chupin and Fantasy by Maurizio Monge. See the <a href="/credits">credits</a> for them and everything else Chesscards is built on.
	</dd>

	<dt>Why not subscriptions?</dt>
	<dd>Because subscriptions suck unless its necessary, like for the gym</dd>

	<dt>Which spaced repetition algorithm does Chesscards use?</dt>
	<dd>Free Spaced Repetition Scheduler (FSRS)</dd>

	<dt>Is Chesscards not the same as Chessable?</dt>
	<dd>
		Chesscards uses active recall and spaced repetition to remember and
		understand concepts with flashcards, whereas Chessable uses active
		recall and spaced repetition to remember specific moves.<br>
		For example...
	</dd>

	<dt>How does premade flashcard decks compare to self made?</dt>
	<dd>
		There are good arguments for both, the process of figuring out what to
		make flashcards of and formulating them is good for learning but is
		also very time demanding and the flashcards are made by someone who is
		learning the subject. A premade deck is (hopefully) well thought out,
		the order of the cards is logical to a larger degree, it is created by
		an expert and you save a lot of time.
	</dd>

	<dt>
		Is remembering things, e.g. SQL syntax waste of time now that we can
		just ask AI?
	</dt>
	<dd>
		I would argue no, flashcards causes both memory and understanding, both
		are relevant for prompting an AI, validating AI output, knowing what is
		possible and writing yourself without AI
	</dd>

	<dt>Different card types?</dt>
	<dd>
		They are built the same way, but tactic cards come back on a fixed
		ladder of waits (14, 60 and 180 days, unless the deck's settings say
		otherwise) and retire after the last; basic cards follow fsrs scheduling
	</dd>
</dl>

<style>
	/* a definition list, not the old Q:/A: prefixes: the question already
	   reads as a question, so the letters were doing no work */
	dl {
		margin: 0;
	}
	dt {
		font-weight: 600;
		margin-top: 18px;
	}
	dt:first-child {
		margin-top: 0;
	}
	dd {
		margin: 4px 0 0 0;
		color: #404040;
	}
</style>
