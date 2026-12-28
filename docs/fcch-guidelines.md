# Chess flashcard guidelines

How Claude creates chess flashcards from a book, for the chesscards app.
Invoked via `/fcch`. The card-quality principles are shared with
`/home/kvothe/bio/fc-guidelines.md` — read that file too; this one covers only
what is different for chess. Where the two disagree about chess, this file
wins.

## Workflow

1. Read the named chapter. From a book PDF in `/home/kvothe/books/` (they are
   large — use `pdftotext` on the page range; find the range by extracting the
   whole text once and locating the chapter heading), or from a Chessable
   course through Claude in Chrome: open the chapter's /learn/ URL, switch the
   side panel to book mode, and step its variations with "Next variation".
   Never answer MoveTrainer's prompts — that writes study progress to the
   user's account. The `/fcch` command has the details.
2. Draft the cards per the rules below.
3. Show the cards in the reply as readable pairs — position, prompt, answer —
   and wait for approval. Do NOT write anything yet.
4. After approval, write a spec JSON and import it:
   `cd /home/kvothe/chesscards/web && node scripts/import-deck.mjs <spec> --apply`
   (run it without `--apply` first — that validates and reports without
   writing). Specs live in `/home/kvothe/chesscards/specs/`.

   **Every card needs a stable `id`**, unique within the spec and never
   recycled. The importer keeps `<spec>.lock.json` mapping id to card, so
   editing a card updates it in place and its review history survives.
   Reordering cards in the spec reorders the chapter. Dropping a card from the
   spec is reported but not acted on; `--prune` deletes it, and says so when
   the card had been studied. Never fix a card by deleting and re-adding it —
   that throws away everything the scheduler has learned.
5. If a correction looks like a general preference, propose adding it here and
   ask before writing it.

## Deck, chapter, card

The app has no tags. The only structure is **deck → chapter → position**
(a spec chapter is a deck inside the spec's deck: decks nest, as in Anki,
and a chapter of a chapter is a deck inside that one).

- **deck** = one opening, from the player's side (e.g. "Caro-Kann").
- **chapter** = one variation section.
- **position within chapter** = the order cards are studied.

### Chapters come from the book, and then they are fixed

Default to the author's own subsections — they thought about the division, and
a book chapter for one opening already subdivides by variation. FCO's Caro-Kann
chapter, for instance, gives Exchange Variation / Panov Attack / Advance
Variation / 3 Nc3, 3 Nd2 / Classical Variation / 4...Nd7 / 4...Nd7 5 Bc4 /
4...Nd7 5 Ng5.

The last argument to `/fcch` may override this with a free-text instruction
("divide by Black's third move", "main lines first, sidelines last").

**The scheme is decided once per deck, not per invocation.** A deck is built
over many sessions; chapter two cannot re-decide the division. So:

- On the first run for a deck, establish the chapters and record the scheme in
  the "Decks" section at the bottom of this file.
- On later runs, read that record and the deck's existing chapters and treat
  them as authoritative. Slot new cards into the matching chapter; create a new
  chapter only for genuinely new material, appended at the end.

### Chapter order is by popularity, not by the book

Chapter order is study order: the app gates a chapter behind 80% of the
previous one being graduated (`GRADUATED_SHARE` in `web/src/lib/deck-tree.js`).
Books order sections by theoretical completeness, so following the print order
means grinding rare lines to 80% before reaching the one you actually face.

So take the *division* from the book and the *order* from how often the line is
played at the user's level — most common first. FCO's Caro-Kann runs Exchange →
Panov → Advance; the deck runs Advance first. State the reordering in the draft
so it is a visible decision.

The first chapter is always an **Overview** (see below), regardless of the
book's structure.

## The Overview chapter

Every opening deck opens with an Overview chapter, built from the book's own
chapter introduction. It covers: the first moves and *why* they are played
(the idea that distinguishes this opening from its neighbours), the main
strategic upside and downside, and which variations exist with roughly how
often each is met.

**Overview cards ask for recognition; variation chapters ask for moves.** This
is not a style preference — the importer skips any card whose front already
exists in the deck, so an overview card posing the same position as a variation
card would be silently dropped. Keep them structurally distinct:

- Overview: *"3 e5 — which variation is this, and what is Black's plan?"*
- Advance chapter: *"White has played 3 e5. What do you play, and why?"*

History follows the general rule in `/home/kvothe/bio/fc-guidelines.md`: not
carded by default, listed separately in the draft as candidates for the user to
pick from. The parts worth keeping are usually evaluation rather than history
("long dismissed as drawish, which is now known to be wrong").

## Statistics

Frequencies are worth carding — knowing that you will meet the Advance far more
often than the Fantasy is what tells you where to spend effort. But they move,
and they differ by rating band, so a bare percentage rots.

Every statistic on a card carries its source, rating band and date:

> Q: After 1 e4 c6 2 d4 d5, how often does White play 3 e5 (Advance)?
> A: C: about 40% — the most common choice. (Lichess, 2000-2200, Aug 2026)

Prefer the rank ordering to the exact number where both would do — rank is what
you act on and it is far more stable. Where the book gives no figures, source
them from the Lichess opening explorer filtered to the user's rating band, and
say so on the card.

## The atom is a position, not a line

This is the rule that matters most. **Never card a whole variation as one
card.** A ten-move line as a single card is unreviewable: you fail on move 9
and re-drill the eight moves you already knew, and the scheduler can never
separate the part you know from the part you don't.

One card per **decision point** — a position where the player to move has
something to get right. A ten-move line becomes four or five cards, each
scheduled independently.

- Only card decisions for **the side the deck is for**. The opponent's moves
  are context, not answers.
- **One board, on the front — never a copy of it on the back.** A front board
  carries its own answer layer: study renders the front with
  `revealed = isCardTurned` (`study/+page.svelte`), so turning the card
  reveals that board's hidden moves and annotations **in place**. Putting a
  plain board on the front and a solved copy on the back shows the position
  twice on the answer screen and is always wrong. The back is for prose.
- **The line goes on the board, and the board opens at the question.** Give
  the board the start position and the whole line the source gives up to the
  position being asked about. The board opens at its last move
  (`Chessboard.svelte`), so the lead-in is never replayed — it sits in the
  move line underneath, one step away, for when the position needs explaining.
- **A single-move answer is a green arrow, not a played move.** The line stops
  at the question and `solutionArrows` reveals the move, keyed by the ply the
  board is showing (the number of context moves). It is also the only way to
  say "any of these two or three moves".
- **An answer that is a sequence goes in `moves`**, with `solutionFrom` at the
  ply where it begins: everything from there is hidden until the card is
  turned. A forced three-ply punishment, a tactic.
- The prompt therefore says none of it: "What do you play and why?" and
  nothing more, because the board carries the road to the position.
- **Anything that gives the answer away must ride the solution layer.**
  `annotations` (`arrows`/`markers`) show immediately, including before the
  turn; `solutionAnnotations` (`solutionArrows`/`solutionMarkers`) appear only
  on reveal, and they work independently of `solutionFrom` — a board with no
  moves at all can still reveal arrows on turning. Use the plain layer only
  for marking part of the *question*.
- Set `orientation` to the side being played, always. A Caro-Kann deck is
  studied from Black's side.

## Card the position the author is talking about

A claim stated in general terms is nearly always made *about* a concrete
position, and the pieces on that board are part of the claim. Find the position
the author is standing on when he says it, and card that one — not the earliest
position where the structure appears.

The tell is the line he gives to back the claim. Replay it from the FEN you
chose: if it is illegal there, you have the wrong position. If it is legal but
lands differently than he describes, some piece is doing work the card has to
name — "the knight covers e5, so the trade wins nothing there" is the whole
point of the note, and a card without the knight teaches the opposite.

This is the one place the importer cannot help: it replays a board's `moves`,
so a card whose answer only *names* a line in prose is unchecked. Put the line
on the board (`moves` with `solutionFrom`), and the check comes for free.

## Card types

**Move cards** — a position, the prompt **"What do you play and why?"**,
answer = the move plus one line of reasoning. The backbone of an
opening deck. The *why* is not optional: a move memorized without its idea does
not survive the first deviation.

The prompt is that question and nothing else: the moves that reach the position
ride on the board, as many as the source gives, and the board opens at the last
of them (see "The atom is a position"). Add a clause only for what the board
cannot show ("4...Nd7 is met the same way"). Cards whose answer is a forced
sequence keep their own verb ("punish it"), and plan, recognition and why-cards
ask their own question.

**Every prompt names the opening.** A deck spans several defences and the board
cannot say which one it is showing, so the prompt opens with the name: "In the
Philidor, what do you play and why?", "In the Petroff, what is your plan?" The
name and nothing else — never the moves that reach the position ("in the
Petroff after 3.Nc3 Bb4"), because the move line under the board already spells
them out. The exception is the recognition card whose answer *is* the name
("Which defence is this?"), which stays silent.

**Plan cards** — "what is Black's plan in this structure?", "which piece is
White's problem piece and why?". Prose, no single forced move. These are the
cards that make the repertoire transferable, and they are the ones books like
FCO are actually written to teach. Do not let move cards crowd them out.

### Plans and branches, not every move

Card the positions where the player has something to **decide** or a plan to
**hold** — not every move of the line. Three shapes carry a chapter:

- **Plan cards** — "your king is on the queenside, what is your plan?", "why is
  taking on e5 not as promising as it looks?" The idea the position turns on,
  stated once and deep enough to cover the next few moves.
- **Response cards** — one per option the opponent really has at a branch,
  asked at the position where they have just played it. The board shows their
  move, so the prompt stays "What do you play and why?".
- **Move cards only where the move is the point** — a refutation, a trap, or a
  counter-intuitive move the source itself flags (4.dxe5!, 6.Nde2!, 6.h3!).

Do not card the routine moves in between: recaptures, developing moves and plan
continuations whose only *why* is the plan a plan card already carries (5.Nc3,
"we cover the pawn and develop our knight"; 7.Qd2, "we continue with our plan").
A deck built from a Chessable course has a further reason to skip them —
MoveTrainer already drills move-by-move recall, so the deck's job is what the
trainer does not test: the plans, and the replies to the moves that leave the
course's line.

**Trap and refutation cards** — "White has just played X, which loses a pawn —
how?". Card the punishment for the natural mistake, not every sideline.

**Puzzle cards** (`card_type: "puzzle"`) bypass FSRS: Correct climbs the
deck's ladder (14, 60 and 180 days by default, then finished), Incorrect starts
it over and comes back the next day. Use them for puzzles solved afresh each time
(mate patterns, drills), never for repertoire knowledge.

## Density

Focused, not exhaustive. An opening book gives far more than a player needs:
FCO deliberately covers every respectable line, including ones nobody will
meet. Card the main line deeply and the sidelines only to the depth of "know
the first few moves and the idea".

Do not card:

- Lines the book itself flags as rare, dubious or historical.
- Evaluation prose that is not actionable ("the position is roughly balanced").
- Move-order subtleties beyond the player's level.
- The opening's history, naming, or who played it — same rule as `/fc`.

Depth heuristic: main lines to the point where the middlegame plan is clear
(often 10-12 moves); sidelines to the branch point plus the refuting idea.

## Positions and FENs

Book diagrams are usually **images** — the FEN is not in the text, only the
moves are. So derive positions by replaying the moves from the move-one
starting position with chess.js, and give the card either the derived FEN, or
the standard start position plus the full move list.

Every FEN and every SAN line must be validated before import. The importer
(`web/scripts/import-deck.mjs`) does this — strict FEN, chess.js replay,
annotation bounds, `solutionFrom` bounds — and writes nothing if any card
fails. Nothing on the server validates content, so a spec that skips the
importer's checks will silently store broken cards.

## Annotations

**An arrow is a move, and a move arrow is green.** On a card that starts at its
position, the answer is revealed as `solutionArrows` in `success` green, drawn
from the moving piece's square to its destination — that is what arrows are
for, and the only thing they are for. It is also the only way to say "any of
these two or three moves", which a played `moves` list cannot express.

- Green (`success`) for every move arrow, whoever plays the move — Black's
  mistake gets the same green as White's answer.
- No idea arrows: the diagonal a bishop wants, the square a knight heads for,
  a piece's line of force. Those go in the answer prose, not on the board.
- **Never draw an arrow along a move that the board already plays.** The move
  line names every move and the pieces visibly move, so the arrow would be pure
  noise — and since the answer now rides in `moves` behind `solutionFrom`, most
  cards need no arrow at all. One earns its place where there is no move to
  read: two or three moves that would all do, a plan several moves ahead.
- Markers still mark a *square* the answer turns on (the mate square, the
  outpost). Use them sparingly — a board covered in annotation teaches
  nothing.

## Moves in the text

Square brackets in a spec's `text` make the moves inside them clickable: the
card's board plays them (`import-deck.mjs` documents the syntax — `[3...exd4
4.Nxd4]`, `[6.Bf4](2)` for a second board, `[4.d4 | 4...exd4 5.Nxd4]` to play a
move the sentence does not write out).

- **Only moves the board does not already play.** A move on the board's own
  line is named by the move line under it and reached by stepping there, so a
  bracket around it buys nothing and pills the prose for no reason. Where a run
  starts on the line and then leaves it, only the part that leaves is
  clickable — the importer splits it there.
- **A line, not a move.** A single move named in an answer is prose: on most
  cards it IS the answer, and the board is right in front of you. Brackets earn
  their place around a sequence the reader cannot otherwise reach — a
  transposition, a refutation, the sample line a plan runs through.
- A move that does not play from where it is hung fails validation, so the
  prose and the boards cannot drift apart unnoticed.

## Formatting

**Bold only where the source bolds.** The card text carries the book's own
emphasis and nothing else: no bolding of moves, names or key phrases that the
book sets in plain text. `**` in a spec should be traceable to the page.

## Inherited from `/fc`

These carry over unchanged and are not repeated here: atomicity, precision,
tractability, effortful fronts, concise answers, redundancy and both-direction
asking, comparative cards, examples, context-free phrasing, and
**correctness outranks faithfulness** — where the book is wrong or its analysis
has been superseded, card the corrected version, say so on the card, and flag
it in the draft.

One chess-specific addition to that last rule: opening theory ages. Where a
book's recommendation is known to have been refuted or fallen out of favour,
flag it at the draft stage rather than carding it as current.

## Decks

Record each deck's source and chapter scheme here as it is created.

### Caro-Kann — created 2026-08-20

Source: FCO (*Fundamental Chess Openings*, Van der Sterren), Caro-Kann Defence
chapter, `~/books/fco.pdf` pages 1197-1245. Studied from Black's side.
Spec: `~/chesscards/specs/caro-kann.json`.

Division: FCO's own subsections, plus an Overview first and a Sidelines last.
Order measured from the Lichess explorer, 1400-1800, all time controls,
Aug 2026 (78M games) — after 1 e4 c6 2 d4 d5: 3 e5 41%, 3 exd5 31%, 3 Nc3 19%,
3 f3 3%, 3 Nd2 3%, 3 Bd3 1%, 3 Nf3 0%.

1. Overview
2. Advance Variation (3 e5) — 41%
3. Exchange Variation (3 exd5) — 31% with Panov
4. Panov Attack (3 exd5 cxd5 4 c4)
5. Classical Variation (3 Nc3/Nd2 dxe4 4 Nxe4 Bf5) — 22% combined
6. 4...Nd7
7. 4...Nd7 5 Bc4
8. 4...Nd7 5 Ng5
9. Sidelines — FCO's alternatives to 2 d4: 2 d3 (King's Indian Attack),
   2 Nc3/2 Nf3 (Two Knights), 2 c4

FCO's print order is Exchange -> Panov -> Advance; this deck leads with the
Advance and puts the Classical after the Exchange, per the measured
frequencies.

### sielecki e4 ai — created 2026-09-03

Source: Sielecki's 1.e4 course on Chessable, read in book mode through the
browser rather than from a PDF (https://www.chessable.com/learn/188863).
Studied from White's side. Spec: `~/chesscards/specs/sielecki-e4-ai.json`.

Division: one chapter per course variation, cards in the variation's own
order — the author's sidelines (his A/B/C/D options) carded where he raises
them, rather than gathered at the end. Chapter order will follow how often
the defence is met, once there is more than one.

Reworked 2026-09-05 to "Plans and branches, not every move": the routine
move cards were merged into plan cards and pruned.

1. Philidor 3...Bg4 — 1.e4 e5 2.Nf3 d6 3.d4 Bg4 4.dxe5!, the Opera Game
   refutation, plus the 3.d4 overview that opens the variation.
2. Philidor 3...exd4: 5...c5? — 4.Nxd4 Nf6 5.Nc3 c5? 6.Nde2!, the knight's
   road to d5 (Nd4-e2-f4) and why the pawn push weakens it. The chapter's
   note on Black's rare fifth moves waits for the 5...Be7 chapter, which is
   where that setup is taught.
3. Philidor 3...exd4: 5...Be7 — 5.Nc3 Be7 6.Bf4!, the queenside-castling plan
   (Qd2, O-O-O) and the f3/g4/h4 pawn storm, plus the rare fifth moves
   (5...g6, 5...c6, 5...Nc6), which get the same setup.
4. Petroff 3.Nc3 Bc5? — 2...Nf6 3.Nc3 (the transpositions it invites: 3...Nc6
   4.d4 Four Knights Scotch, 3...d6 4.d4 Philidor) and the refutation of the
   Stafford-style gambit 3...Bc5? 4.Nxe5, with 6.h3! and the 6.Bc4?? Ng4! trap.
   Appended after the Philidor chapters rather than ahead of them (2...Nf6 is
   the more common defence, but those chapters are already studied).
5. Petroff 3.Nc3 Bb4 — 4.Nxe5 and the concept that answers every move order
   Black uses to regain the pawn (Nd3 retreat, always dxc3, Be2 and O-O), the
   5...Nxe4?? 6.Qg4! double attack, and the two plans after 8.O-O: f3/Bg5 to
   evict the e4-knight, and Nf4/c4 to open the position for the bishops.
