<h3>Lines of moves in text</h3>
<p>
	Write a line of moves in braces, <code>{"{4...Qh4? 5.g3}"}</code>, anywhere in a card's text. On the card the
	braces are gone and the moves are blue: click one to play the line to it on the board, or step through the
	card's lines with <kbd>Shift</kbd> + <kbd>←</kbd> <kbd>→</kbd>.
</p>
<ul>
	<li>
		<strong>Which board.</strong> The nearest board above the text, reading the front before the back, or the
		first board below when there is none above. For another board, put its number first:
		<code>{"{2 4...Nd5}"}</code>.
	</li>
	<li>
		<strong>Where it starts.</strong> At its first move's number on that board's own line: <code>4.</code> is
		White's 4th move, <code>4...</code> Black's. It can start anywhere on the board's line, after its last move
		too. Each line stands alone and does not continue the one before it.
	</li>
</ul>

<h3>Writing a line the one right way</h3>
<p>A line has exactly one correct spelling, the one the Insert moves button writes:</p>
<ul>
	<li>standard notation: <code>O-O</code> with the letter O, <code>Nf3+</code>, <code>Qxf7#</code>, <code>e8=Q</code>, and no extra letters (<code>Ngf3</code> only when another knight could also go to f3)</li>
	<li>every White move with its number, <code>5.Ng5</code>; a Black move only when it opens the line, <code>4...Nf6</code> with three periods</li>
	<li>one space between moves, no space after a number, and no space just inside the braces</li>
	<li>the board's number only when the line is not for the default board, with one space after it</li>
	<li>the one freedom: an annotation straight after a move, <code>!</code> <code>?</code> <code>!!</code> <code>??</code> <code>!?</code> <code>?!</code>, after any <code>+</code> or <code>#</code></li>
</ul>
<p>
	Written any other way, the line is underlined in red from where it goes wrong, and the card shows it as it was
	written, braces and all. Preview on the Add cards page shows the card as it will look.
</p>

<h3>Insert moves</h3>
<p>
	The Insert moves button in the toolbar makes a new line by playing it: the board stands at the end of its
	line, or step it back to where the line should start, then play the moves. Take back removes the last one,
	and Insert writes the line at the caret (after the line the caret is in, if it is in one). A line already
	written is changed by editing its text.
</p>
