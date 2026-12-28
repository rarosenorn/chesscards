---
name: fc-line
argument-hint: <course variation title, e.g. "Three Knights 3.Nc3 Bc5 4.Nxe5 Bxf2+ #1"> [deck]
description: Turn one Chessable course variation into flashcards in the user's own opening-deck style (a tree of branch cards and "next N plies" cards up to the next branch, backs in the course's own words, every course point covered) and import them straight into the deck. Use when the user names a Chessable line/variation to card, or asks for cards "the same way" as the Sielecki deck.
---

# Cards from one Chessable variation

Default deck: `My First Chess Opening Repetoire - Christof Sielecki` (the user's
hand-made deck; spelling as in the app). Spec: `specs/sielecki-manual.json`,
one spec chapter per deck directly inside the deck. Course: Sielecki's 1.e4,
https://www.chessable.com/learn/188863. Another deck → its own spec in
`specs/`, named after it. Other decks so far: Sielecki's Black course
(learn/214001) → `specs/sielecki-black-manual.json`; Sethuraman & Surya's
Dragon Sicilian (learn/388282) → `specs/dragon-manual.json`. Black decks:
orientation "b", Quickstart boards `openAt`/`solutionFrom` 1.

No draft round: build, import, commit, then tell the user to check the cards
in the app. They review there and ask for edits.

## 1. Read the variation

Claude in Chrome, in a tab of your own. Open the course URL, click the
variation's title in the left sidebar (use `find`), then the book icon at the
top right of the side panel for book mode, and `get_page_text`. Read only the
named variation. **Never answer MoveTrainer prompts** — that writes study
progress to the user's account. Close the tab when done.

The text is the course line with the author's prose after each move, plus the
chapter introduction every variation of the chapter repeats.

## 2. List every course point first

Before writing a card, list every point the text makes — this is the
coverage contract, the cards must cover all of it:

- each move of the main line and the reason given for it
- every alternative the author names, for either side: lettered options
  (A/B/C/D), "?"/"??"/"?!" moves, "you can also consider", "less precise"
- every trap and refutation, including one-liners like "4...Qh4? 5.g3 is
  easily defused" — each gets its own card
- evaluations and plans ("our king is vulnerable", "Qe1-g3, Be3, double rooks")
- sample continuations given in prose

Every item ends up either as a card's question or on a card's back. Nothing
the course says is left out because it looked minor.

## 3. Card shapes

Follow the tree: at each branch a card asking which moves we look at, then a
card per line until the next branch. Always context, and ask why.

**Cards are atomic, and everything on a back is asked for on its front**
(since 2026-11-28, Sielecki decks left as they are). A second question is a
second card. Whatever else the course says at a position (an opponent move's
plan or risk, a drawback, an evaluation, why not X) becomes its own card
there, never an extra paragraph on another card's back.

At a branch, the opponent's options go most common first: the main line's
cards before the side lines', and the same order for the arrows' bullets on
the branch card's back. The course's own order gives way to this.

- **Branch card** — "What are Black's 5 main moves after 4.Nxe5! ?" / "What
  are Black's 2 main moves after 6.d4, and how do they turn out?". Always this
  wording, with the number of moves the answer holds — never an open "What
  are Black's options after …". Board opens at the branch; one green
  `solutionArrows` arrow per candidate; back = a bullet per candidate with the
  author's verdict on how it turns out, not why it is played.
- **Move card** — "What is your move after 3...Bc5?! and why?". Board opens at
  the position (the board itself tints the squares of the opponent's last
  move — no arrow for it), the answer as a green `solutionArrows` arrow; back = the move and the author's
  reason. A second ask the course has ("Which bishop move is less precise?",
  "why not 6...Bg7?") is a card of its own.
- **Line card** — "What are the next 5 plies following 4...Bxf2+?!, and why?". One card
  for the whole stretch from the question to the next branch (or the line's
  end), never chunked: the number is however many plies that stretch holds.
  The board carries the whole line including the answer; `openAt` and
  `solutionFrom` at the question; back
  = one "- " bullet per ply: "- 5.Kxf2 We have to take the bishop, no choice."
  Only the ply's reason, a sentence or so; the course's longer evaluation of a
  ply ("the e5 push often creates as many problems as it solves: ...") is its
  own card at the position after it.
- **Refutation card** — one per bad opponent move the course refutes
  (4...Qh4?, 4...Nf6?), as a move or line card from the position after it.
- **Why-not card** — for "Black can't play X because Y" and "why not our
  natural move": the position, both candidate arrows on reveal, the reason.
- **Plan card** — "After 9...h6, what is your plan?", back = the author's plan.
- **Opponent-idea card** — the course on an opponent move's idea, each point
  its own card at the position after it: "What is White's plan with 6.f4 (the
  Levenfish Attack)?", "What is the long-term risk of 6.f4 for White?", "What
  is the drawback of castling long for White after 11.Qd2 ?", "How has
  White's e5 operation turned out after 8...Nd7 ?". No answer moves; an
  arrow on reveal where the answer names one (...Rb8). It comes right after
  the card that plays that move, or first in the subdeck its move starts.

**The opponent's move is already played on the board** (openAt is the ply
after it) — never a board that stops before the move with an arrow pointing
ahead. No arrow marks it: the app tints the from and to squares of the move
the board stands on (since 2026-10-02), so a last-move arrow is redundant.

Orientation: the deck's side (white for Sielecki 1.e4). Prompts are plain and
short; no bold. A card standing right after the move that starts a named
variation (the course's name, else the standard one when unambiguous) names
it after that move: "What is your move after 6.f4 (the Levenfish Attack),
and why?"; Quickstart "Play the 6.f4 (Levenfish Attack) line from
White's first move." — no opening name in a one-opening deck (the Dragon
course), only in repertoire decks of several. Never where the name is the answer
("which opening do you reach?") or the card's own answer move starts it.

## 4. Wording

Backs use **the course's own sentences**, trimmed — not paraphrase. Where the
course gives no reason (e.g. "easily defused"), add a short factual one, prefixed
"claude:" on the card ("- 5...dxc6 claude: Black recaptures."), and say so in
the final message. **The answer and the line that explains it ride on the board as back moves**
(`moves` past `solutionFrom`), not in the text: a move card's board carries
the answer move and the author's continuation after it ("4.Nxe5, based on the
idea 4...Nxe5 5.d4" → moves ...Bc5 | Nxe5 Nxe5 d4), with the green answer
arrow kept on reveal. Brackets are only for lines that leave that one line —
alternatives, refutations, "can't play X". Put those side lines in brackets so
they play on the board: `[4...Nf6 5.Nxc6 dxc6 6.h3]`, `[7.Bd3 Qf6+]` (syntax
in `web/scripts/import-deck.mjs`). Every bracketed line **starts with its own
first move, numbered** so it hangs at the right ply — `[4...Nf6 5.Nxc6 dxc6
6.h3]`, `[7.Bc4]` — and never with the board-line move it branches from: a
line opens (Shift+arrows) on its own first move, played and tinted on the
board, and steps back only to the position that move is played in (since
2026-10-04). On a branch card
**every candidate is a bracketed line**, even a single move (`[4...Bxf2+]?!`),
so Shift+arrows step through them all — unless the same bullet also has a
bracketed line starting with that move: then the lead move is plain text
(`- 7.Na3? [7.Na3 d4] is great for Black.`), so Shift+Right doesn't stop on
the same move twice (since 2026-11-20). Annotation marks go after
the bracket when they belong to its last move; inside a bracket they are
dropped. Never brackets on moves the board's own
line plays, never in a front that would give the answer away.

## 5. A whole course chapter: Quickstart first

A course chapter (asked for by name, e.g. "the Scandinavian chapter") becomes:

- **Quickstart cards** — one per trainer line of the chapter, in the deck's
  first chapter "Quickstart" after the previous course chapter's, most common
  line first (as the subdecks), so the skeleton is learned before the detail. Front "Play the <opening> line with 4...X and 5...Y from the first
  move." (course marks kept: "4...Bxf2+?!"); board from the start position,
  the whole trainer line, `solutionFrom: 0`, `interactive: true`; back = one "- "
  bullet per ply in the course's words ("claude:" where it gives none), no side
  lines. Ids `<prefix>-ov-<line>` with a prefix new to the deck (`fr-ov-dxc4`).
- **Orange arrows** — on each Quickstart line card, at the ply right after
  each Black move from Black's 3rd move on, one `["warning", from, to]` arrow
  per other Black move at that position in any Quickstart line. Never for
  Black's 1st or 2nd move; never for our moves. Written by
  `cd web && node scripts/quickstart-arrows.mjs ../specs/sielecki-manual.json --write`
  (without `--write` it lists the cards whose arrows differ).
- **Quickstart alt lines** — then, from the repo root,
  `python3 web/scripts/sielecki-movetext.py`: it ends every Quickstart line
  card's back with "# Alt lines" and a numbered list of the same chapter's
  other lines, in deck order, each named as its card names it and playable
  from where it leaves the card's line, as one unbroken run of that trainer line's moves (no marks, no splits). It groups cards by id prefix: add the new prefix
  to `group_of` if it should share a group. Both scripts are rerunnable.
- **A subdeck per variation** with the tree in §3, named after the variation
  ("4...Nf6 5...Bb4"), inside a chapter named after the course chapter; what the
  variations share is carded once, at the start of the first.

## 6. Spec and import

Append a chapter (named after the course variation group, e.g. "Three Knights
3...Bc5") or extend the existing one for the same course chapter. Every card a
stable, never-reused `id`. Boards: start FEN
`rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1`, the full SAN line,
`openAt`, `solutionFrom`, `arrows`/`solutionArrows` keyed by ply index as
strings, arrows `["success", from, to]`. Every board with a `solutionFrom`
gets `"interactive": true` — in study the answer is played on the board, not
revealed. An interactive board's first hidden move is always ours: open it after the
opponent's move, never before it.

```bash
cd web && node scripts/import-deck.mjs ../specs/sielecki-manual.json          # dry run, must pass
cd web && node scripts/import-deck.mjs ../specs/sielecki-manual.json --apply
```

Look at the dry run before `--apply`: updates you did not make are the user's edits in
the app; stop and ask. Then commit the spec and its `.lock.json`. Report in two lines: chapter,
card count, and any reason you supplied that the course did not.
