<script module>
	// Arrows pressed with no board holding the keyboard (after a click on
	// the card's text, say) go to a board anyway: the one that held it last,
	// or else the card's first board with moves, the one that takes focus as
	// the card arrives
	let lastBoard = null;
	const autoBoards = new Set();
	// a board out of sight (Study's card while it is in its editor) takes none
	const takesStray = el => el?.isConnected && el.tabIndex === 0 && !el.closest("[hidden]");
	const strayArrowBoard = () => {
		if (takesStray(lastBoard)) return lastBoard;
		for (const el of autoBoards) if (takesStray(el)) return el;
		return null;
	}
	// what uses the arrows itself keeps them
	const ARROW_OWNERS = ".board-wrapper, input, textarea, select, dialog, [role=dialog], [role=radiogroup], [role=tablist], [role=menu], [role=menubar], [role=listbox], [role=slider]";
</script>

<script>
	import { onMount, getContext, untrack } from "svelte"
	import "cm-chessboard/assets/chessboard.css"
	import "$lib/board-themes.css"
	import "cm-chessboard/assets/extensions/arrows/arrows.css"
	import "cm-chessboard/assets/extensions/markers/markers.css"
	import "cm-chessboard/assets/extensions/promotion-dialog/promotion-dialog.css"
	import { Chess } from "chess.js"
	import { possibleCastling } from "$lib/castling.js"
	import { Chessboard, INPUT_EVENT_TYPE } from "cm-chessboard/src/Chessboard.js"
	import { LayeredArrows } from "$lib/layered-arrows.js"
	import { Markers, MARKER_TYPE as PIECE_MARKER } from "cm-chessboard/src/extensions/markers/Markers.js"
	import { PromotionDialog, PROMOTION_DIALOG_RESULT_TYPE } from "cm-chessboard/src/extensions/promotion-dialog/PromotionDialog.js"
	import { normalizeBoard } from "$lib/card-utils.js"
	import { replayMoves, showAnnotations, isPositionFinished, moveSquares, looseChess } from "$lib/board-utils.js"
	import { playMoveSound } from "$lib/sounds.js"
	import { tryMove, castleSquare } from "$lib/puzzle.js"
	import { DEFAULT_BOARD_PREFS, boardStyleProps, hasBlackBorder, withSpriteCache } from "$lib/board-prefs.js"
	import { modalState } from "$lib/modals.svelte.js"

	// `board` is a board object ({ fen, moves, annotations, solutionFrom,
	// solutionAnnotations, orientation }) or a legacy FEN string; `children`
	// renders between the board and the move line (e.g. the card editor's
	// FEN/Duplicate/Edit row).
	// `revealed` controls the solution layer: while false, moves from
	// solutionFrom on stay hidden and only the question annotations show; when
	// true the full line shows and solutionAnnotations add to annotations
	// per position. `authorView` (editors/browse) tints the answer segment of
	// the move line so authors see what study hides; study turns it on with
	// the reveal, where it marks the same boundary in a line already shown.
	// `number` is the board's display number, shown in the strip above it when
	// the card has more than one board (the block editor numbers with a CSS
	// counter instead — see CardSideBlockEditor — because numbering there runs
	// across blocks in document order).
	// `aside` is a move clicked in the card's text (tiptap-move-ref): { from,
	// moves, at, nonce }, the branch to play and which of its moves to stop on.
	// The nonce is the click — clicking the same move twice is twice a request
	// to go there. `onPosition` answers back with where the board now stands,
	// in the same terms, so the text can mark the move it is showing.
	// `lines` returns the asides the card's text writes for this board, in
	// reading order, for Shift+arrows to step between.
	// `recording` is the "Insert moves" panel making a line on this board
	// (move-recording.svelte.js): the board stands where its moves have got
	// to and takes the next one, which it hands back to the panel — or, stepped
	// back onto its own line, takes the first move of a line starting there.
	// `onSolved` makes a board marked `puzzle` one to be played: until the
	// reveal, the back moves of the side to move are made on the board, the
	// other side's replies play themselves, and onSolved is called when the
	// line is through, with true if no move of it took a second try. Without
	// it (the editors) such a board is an ordinary one. `playable` has it
	// played with the answer on show (browse): the line is all there, and the
	// moves can be made on the board all the same.
	let { board, minWidth = "409px", flushBottom = false, revealed = true, authorView = false, onBack = false, number = null, autoFocus = false, inEditor = false, analysis = false, backDots = true, onSolutionFromChange = null, aside = null, onPosition = null, lines = null, onSolved = null, playable = false, recording = null, holdsRoom = false, children } = $props();

	const boardPrefs = getContext("boardPrefs") ?? (() => DEFAULT_BOARD_PREFS);

	let normalized = $derived(normalizeBoard(board));
	let replay = $derived(replayMoves(normalized));
	// clamped: a solutionFrom beyond the (possibly failed) replay hides nothing
	let solutionFrom = $derived(
		normalized.solutionFrom == null
			? null
			: Math.min(normalized.solutionFrom, replay.moveInfos.length)
	);
	// how many of the back moves a puzzle has had played so far: they join
	// the line as they are found (never moves on while the board is no puzzle)
	let solved = $state(0);
	// a board recording shows its whole line: the panel may write off a move
	// the eye is hiding
	let visiblePlies = $derived(
		revealed || recording || solutionFrom == null ? replay.moveInfos.length : Math.min(solutionFrom + solved, replay.moveInfos.length)
	);
	let positions = $derived(replay.fens.slice(0, visiblePlies + 1));
	// the aside being followed off this board's line, if any, and how far into
	// it the board has gone — the rest of it is below, past the line's own
	// stepping, which it borrows
	let following = $state(null);
	let asidePly = $state(null);
	// something to step through: the board's own line, or an aside followed
	// onto a board that has none
	let hasMoves = $derived(positions.length > 1 || following != null);
	// the card's text writes lines for it: a board with none of its own moves
	// takes the keyboard all the same, for Shift+arrows to open them. Read off
	// the text once it is on the page, again for each card and each reveal.
	let hasLines = $state(false);
	$effect(() => {
		void board;
		void revealed;
		hasLines = !inEditor && (lines?.() ?? []).length > 0;
	});
	let takesKeys = $derived((hasMoves || hasLines) && !inEditor);
	// author view lists the whole line at all times (a divider marks where
	// the back begins); the eye only governs what the board itself shows,
	// so back moves are inert while it is closed
	let lineMoves = $derived(authorView ? replay.moveInfos : replay.moveInfos.slice(0, visiblePlies));

	// A board opens where its author set it to (openAt), else at the start of
	// its line; never past what the reveal still hides.
	let openAt = $derived(Math.min(normalized.openAt ?? 0, visiblePlies));
	// svelte-ignore state_referenced_locally -- the effect below re-seeds it per card
	let currentIndex = $state(openAt);
	// Stepping is the only thing a board animates for, and goTo below is the
	// only way to step — so it says so outright. Inferring it from what
	// changed cannot: a swapped-in card, a reveal that lengthens the line and
	// a re-render all reach the same effect with a new position to show, and
	// tweening any of them reads as the pieces shuffling into place.
	let stepping = false;
	// a different board (e.g. next flashcard) starts back at its own question,
	// with nothing followed off it
	const toQuestion = () => { currentIndex = openAt; following = null; asidePly = null; linePlies = new Map(); openedBefore = false; openedAfter = false; resetPuzzle(); };
	$effect(() => { void board; toQuestion(); });
	let displayIndex = $derived(Math.min(currentIndex, positions.length - 1));

	// An aside: moves the card's text writes off this board's line, at a ply of
	// it. Clicking one in the text plays it here — `following` is the branch
	// being played and `asidePly` which of its moves is on the board. The
	// board's own line is untouched underneath, so stepping back off the
	// aside's first move lands on the ply it left. (Its two state fields are
	// declared above, where the line's own reader needs them.)
	let asideReplay = $derived(
		following ? replayMoves({ fen: replay.fens[following.from], moves: following.moves }) : null
	);
	let asideMoves = $derived(asideReplay?.moveInfos ?? []);
	// where each of the text's lines was left, for this card
	let linePlies = new Map();
	const lineKey = ({ from, moves }) => `${from} ${moves.join(" ")}`;
	$effect(() => {
		if (following && asidePly != null && !recording) linePlies.set(lineKey(following), asidePly);
	});
	const followAside = ({ from, moves, at, resume = false }) => {
		// a move the answer is still hiding stays hidden: the text may name it,
		// the board does not show it before the reveal
		if (from < 0 || from > visiblePlies) return;
		currentIndex = from;
		// The click was in the text, so the board does not have the keyboard —
		// and the arrows are how you walk back out of what you just clicked.
		// Taken quietly, as a click on the board itself takes it.
		takeFocus();
		// A move of the board's own line is a jump, nothing more. So is an
		// aside that no longer plays from there — text outlives the board it
		// was written against, and a card that has been edited under it should
		// still land on the position it names.
		const played = moves.length > 0 ? replayMoves({ fen: replay.fens[from], moves }) : null;
		if (!played || played.moveInfos.length < moves.length) {
			following = null;
			asidePly = null;
			return;
		}
		// an aside opens on the first move the text writes
		const key = moves.join(" ");
		const start = lines?.().find(l => l.from === from && l.moves.join(" ") === key)?.start ?? 1;
		following = { from, moves, start };
		asidePly = Math.min(Math.max(at, resume ? start - 1 : start), moves.length);
	}
	// the click arrives as a prop, so only the click is a dependency: the
	// request is answered once, not again when the board re-renders around it
	$effect(() => {
		const request = aside;
		if (request) untrack(() => followAside(request));
	});

	// Recording: the board follows the panel's moves as an aside, off the
	// ply they leave the line at, standing on the last of them; when the
	// panel closes it goes back to where it opened.
	let wasRecording = false;
	$effect(() => {
		if (!recording) {
			if (wasRecording) untrack(toQuestion);
			wasRecording = false;
			return;
		}
		wasRecording = true;
		const from = Math.min(recording.from, replay.moveInfos.length);
		const moves = [...recording.moves];
		untrack(() => {
			currentIndex = from;
			following = moves.length > 0 ? { from, moves, start: 1 } : null;
			asidePly = moves.length > 0 ? moves.length : null;
		});
	});
	// Where a move played now goes: after how many of the recorded moves the
	// board stands — any of them, stepped back to, as well as the last — or,
	// on the board's own line, at the ply it stands on, the first move of a
	// line starting there.
	let recordAt = $derived(
		!recording ? null
			: following && asidePly != null ? { from: following.from, ply: asidePly }
			: { from: displayIndex, ply: 0 }
	);
	let recordingOn = $derived(recordAt != null);
	// a recording board's pieces move, the board itself does not: presses
	// never reach the drag that moves the board between cells
	$effect(() => {
		if (!recording || !chessboardElement) return;
		const stopBoardDrag = e => {
			e.stopPropagation();
			e.preventDefault();
		}
		chessboardElement.addEventListener("mousedown", stopBoardDrag);
		chessboardElement.addEventListener("touchstart", stopBoardDrag);
		return () => {
			chessboardElement.removeEventListener("mousedown", stopBoardDrag);
			chessboardElement.removeEventListener("touchstart", stopBoardDrag);
		}
	});

	// where the board stands, for whoever wants to show it: a ply of its own
	// line, or a ply of the aside it is following
	$effect(() => {
		onPosition?.(asidePly != null && following
			? { from: following.from, moves: following.moves.join(" "), at: asidePly }
			: { from: displayIndex, moves: "", at: 0 });
	});

	// Whose move it is in the position the board OPENS on — the puzzle's
	// premise, which the position alone cannot show and a card's text may not
	// say. Deliberately not the position on screen: it is a property of the
	// diagram, and a marker flipping as you step would pull the eye. The
	// moves are on show while stepping anyway.
	let blackToMove = $derived(positions[openAt]?.split(" ")[1] === "b");
	// nobody is to move in a finished position: the strip keeps its height so
	// the board does not shift, it just has nothing to say
	let finished = $derived(isPositionFinished(positions[openAt]));

	// One-line move list, grouped so the line only wraps between pairs: each
	// pair is a number ("…" appended when black starts it, e.g. black moving
	// first or repeatedly) plus its move(s); each move keeps its move index so
	// clicking selects the position after it.
	const pairsOf = moves => {
		const pairs = [];
		let pairOpen = false;
		moves.forEach(({ san, color }, index) => {
			if (color !== "b" || !pairOpen) {
				pairs.push({ number: pairs.length + 1, ellipsis: color === "b", moves: [] });
			}
			pairs[pairs.length - 1].moves.push({ san, index });
			pairOpen = color === "w";
		});
		return pairs;
	};
	let moveLine = $derived(pairsOf(lineMoves));

	// holdsRoom: before the reveal the line is already as tall as it will be
	// after it, so nothing under the board moves then. Read off a copy of the
	// line, out of sight, with the answer's moves in it.
	let heldLine = $derived(
		holdsRoom && !revealed && lineMoves.length < replay.moveInfos.length
			? pairsOf(replay.moveInfos).filter(pair => pair.moves.at(-1).index >= foldStart)
			: null
	);
	let heldHeight = $state(0);

	// The line under the board is one row to begin with (FOLD_ROWS), when it
	// is longer than that. It is the line's last row, if the move the board
	// opens on is in it; if not, the row starts at the move pair holding the
	// move before that one, so it is the second or third move showing. What is left out stands behind a "…" at
	// that end. Asking for it — the "…", or the board stepped into it by any
	// means — shows everything on that side, until the next card. A "…" that
	// has nothing behind it is not there at all, and takes no room. The
	// editors show the line whole: it is what they are editing.
	const folds = $derived(!inEditor && !onSolutionFromChange);
	// the first move showing and the last (null: to the end), and whether
	// each side has been opened
	let foldStart = $state(0);
	let foldEnd = $state(null);
	let openedBefore = $state(false);
	let openedAfter = $state(false);
	// a copy of the whole line, out of sight, that the widths are read from
	let measureEl = $state();
	const ROW_GAP = 6;
	const FOLD_ROWS = 1;
	// the board the cuts were last worked out for: until they are this
	// board's, they say nothing about where its moves are
	let placedFor = null;
	// Whether the cuts have been worked out at all yet. Not on the server,
	// which cannot measure, nor in the browser before this has run: until
	// then the line is held to one unseen row, so a page load does not show
	// the whole line for a moment and then fold it.
	let placed = $state(false);

	// Lays the line out by the widths measured, as the browser will wrap it,
	// to find what two rows hold.
	const placeFold = () => {
		if (!folds || !measureEl || !moveLineEl) return;
		placed = true;
		// less the line's own padding, and a little more: the widths read
		// are whole pixels and the real ones are not, and over a row of
		// moves the difference can be the one pixel that wraps a pair
		const width = moveLineEl.clientWidth - 4 - 6;
		placedFor = board;
		const pairEls = [...measureEl.querySelectorAll(".move-pair")];
		const all = pairEls.map(el => el.offsetWidth);
		if (width <= 0 || all.length === 0 || all.length !== moveLine.length) { foldStart = 0; foldEnd = null; return; }
		// The cuts are the question's, whoever is looking and whether or not
		// the answer is on show: the answer's moves, played or revealed, join
		// the line and may take it onto a new row, but never push its start
		// out of sight — the line must not be cut again as the card turns.
		const questionPlies = solutionFrom == null ? lineMoves.length : Math.min(solutionFrom, lineMoves.length);
		const widths = questionPlies === 0 ? []
			: all.slice(0, moveLine.findIndex(pair => pair.moves.at(-1).index >= questionPlies - 1) + 1);
		const steps = [...moveLineEl.querySelectorAll(".step-btn")].reduce((sum, el) => sum + el.offsetWidth + ROW_GAP, 4);
		const dots = (measureEl.querySelector(".fold-btn")?.offsetWidth ?? 0) + ROW_GAP;
		// the rows the pairs from `pair` on fall into: [{ pairs, used }]
		const fill = (pair, sizes = widths) => {
			const rows = [{ pairs: [], used: steps + (pair > 0 ? dots : 0) }];
			for (let i = pair; i < sizes.length; i++) {
				if (rows.at(-1).used + sizes[i] > width && rows.at(-1).pairs.length > 0) rows.push({ pairs: [], used: 0 });
				rows.at(-1).pairs.push(i);
				rows.at(-1).used += sizes[i] + ROW_GAP;
			}
			return rows;
		};
		// The answer's moves take what is left of the question's last row and
		// one row more; any after that wait behind a "…" at the end, as a long
		// question's own moves do.
		const answerEnd = (pair, questionRows) => {
			if (lineMoves.length <= questionPlies) return null;
			const rows = fill(pair, all);
			const keep = Math.max(questionRows, 1) + 1;
			if (rows.length <= keep) return null;
			const last = rows[keep - 1];
			while (last.pairs.length > 1 && last.used + dots > width) last.used -= all[last.pairs.pop()] + ROW_GAP;
			const end = moveLine[last.pairs.at(-1)].moves.at(-1).index;
			return end >= questionPlies ? end : null;
		};
		if (widths.length === 0) { foldStart = 0; foldEnd = answerEnd(0, 0); return; }
		// a pair the answer finishes (the question ends on White's move) counts
		// for its question half alone, as it stood before the answer joined it
		const lastPair = widths.length - 1;
		const answerAt = moveLine[lastPair].moves.findIndex(move => move.index >= questionPlies);
		if (answerAt > 0) {
			const button = pairEls[lastPair].querySelectorAll(".move-btn")[answerAt - 1];
			const half = button.getBoundingClientRect().right - pairEls[lastPair].getBoundingClientRect().left;
			if (half > 0) widths[lastPair] = Math.ceil(half);
		}
		// the last rows: the earliest pair the rest of the line fits from
		let tail = 0;
		while (tail < widths.length - 1 && fill(tail).length > FOLD_ROWS) tail += 1;
		const first = moveLine[tail].moves[0].index;
		const opening = openAt - 1;
		if (tail === 0 || opening >= first) { foldStart = first; foldEnd = answerEnd(tail, fill(tail).length); return; }
		// not among them: from the move before the one the board opens on —
		// the whole pair that move is in, never half of one — two rows'
		// worth, the last of them ending early enough for its "…"
		const from = moveLine.findIndex(pair => pair.moves.some(move => move.index >= Math.max(0, opening - 1)));
		const start = moveLine[from].moves[0].index;
		const rows = fill(from);
		const last = rows[Math.min(FOLD_ROWS, rows.length) - 1];
		while (rows.length > FOLD_ROWS && last.pairs.length > 1 && last.used + dots > width) last.used -= widths[last.pairs.pop()] + ROW_GAP;
		foldStart = start;
		foldEnd = rows.length > FOLD_ROWS ? moveLine[last.pairs.at(-1)].moves.at(-1).index : answerEnd(from, rows.length);
	};
	$effect(() => {
		void moveLine; void openAt;
		if (!measureEl || !moveLineEl) return;
		untrack(placeFold);
		const observer = new ResizeObserver(() => placeFold());
		observer.observe(moveLineEl);
		return () => observer.disconnect();
	});

	// the line as it shows: a pair cut into opens on its black move as a line
	// that Black starts does
	let shownLine = $derived.by(() => {
		const start = folds && !openedBefore ? foldStart : 0;
		const end = folds && !openedAfter && foldEnd != null ? foldEnd : Infinity;
		if (start === 0 && end === Infinity) return moveLine;
		return moveLine
			.map(pair => {
				const moves = pair.moves.filter(move => move.index >= start && move.index <= end);
				return moves.length === pair.moves.length ? pair
					: { ...pair, moves, ellipsis: pair.ellipsis || pair.moves[0].index < start };
			})
			.filter(pair => pair.moves.length > 0);
	});
	let cutBefore = $derived(folds && !openedBefore && foldStart > 0);
	let cutAfter = $derived(folds && !openedAfter && foldEnd != null);

	// An opened side can be folded away again: where its "…" stood there is
	// a fold mark for as long as it is open. If the board stands on a move that
	// goes with it, the board returns to where it opened — a move left
	// standing in the hidden part would only open it again.
	let openBefore = $derived(folds && openedBefore && foldStart > 0);
	let openAfter = $derived(folds && openedAfter && foldEnd != null);
	// (the button clicked goes with the click, and would take the keyboard
	// with it: the board takes it back, so the arrows still step)
	const foldBefore = () => {
		if (asidePly != null || displayIndex - 1 < foldStart) jumpTo(openAt);
		openedBefore = false;
		takeFocus();
	}
	const foldAfter = () => {
		if (asidePly != null || displayIndex - 1 > foldEnd) jumpTo(openAt);
		openedAfter = false;
		takeFocus();
	}

	// the board stepped into what a "…" holds opens that side
	$effect(() => {
		void foldStart; void foldEnd;
		if (!folds || asidePly != null || placedFor !== board) return;
		const at = displayIndex - 1;
		if (cutBefore && at < foldStart) openedBefore = true;
		if (cutAfter && at > foldEnd) openedAfter = true;
	});

	// A puzzle board, played. The move asked for is the next back move; the
	// player makes it on the board. Lichess's rule for what counts: the move
	// the line has, or any move that mates. A right move joins the line —
	// green if it was found at once, orange after a wrong try — and the other
	// side's reply plays itself; a wrong one goes back where it came from.
	// Once the line is through the host is told, and turns the card.
	let finds = $state({});
	// a wrong move stands unanswered. One wrong move marks the whole puzzle:
	// the tag is red, with a cross, from then on — only the move itself turns
	// orange with its check once it is found
	let missed = $state(false);
	let anyMiss = $derived(missed || Object.values(finds).includes("late"));
	// played through to the end: "clean", or "late" if any move took a
	// second try. Not set by Show — that is the answer given, not found.
	let puzzleDone = $state(null);
	let puzzleTimer = null;
	const resetPuzzle = () => {
		clearTimeout(puzzleTimer);
		clearTimeout(takeBackTimer);
		cmBoard?.removeMarkers?.(PIECE_MARKER.frameDanger);
		solved = 0;
		finds = {};
		missed = false;
		puzzleDone = null;
	}
	// A card turned back over (study's Hide) is the question again, as it
	// first came: every board back where it opened, off any line the text
	// had it follow, and a puzzle started over from the first move.
	let wasRevealed = false;
	$effect(() => {
		const now = revealed;
		if (wasRevealed && !now) untrack(toQuestion);
		wasRevealed = now;
	});
	// How a move of the line shows: as the player found it. A move only shown
	// (the card turned before it was played) is a plain move.
	const foundAs = index => finds[index] ?? null;
	let puzzling = $derived(
		!!normalized.puzzle && !inEditor && (playable || (!!onSolved && !revealed && !authorView))
			&& solutionFrom != null && solutionFrom < replay.moveInfos.length
	);
	let solver = $derived(solutionFrom != null ? replay.fens[solutionFrom]?.split(" ")[1] : null);
	// the board is waiting for the player's move: on the position the next
	// move to find is made from, with the line not yet through, and theirs
	// to make
	let frontier = $derived(solutionFrom + solved);
	let awaiting = $derived(
		puzzling && !puzzleDone && asidePly == null && displayIndex === frontier
			&& frontier < replay.moveInfos.length
			&& positions[displayIndex]?.split(" ")[1] === solver
	);
	// at once — but not inside the board's own handling of the move that
	// finished it, which has still to put the piece down
	const markDone = () => puzzleDone = Object.values(finds).includes("late") ? "late" : "clean";
	const finishPuzzle = () => {
		const clean = markDone() === "clean";
		puzzleTimer = setTimeout(() => onSolved?.(clean), 0);
	}
	// the other side's reply, a beat after the player's move; if the line
	// ends on the player's move, or on this reply, the puzzle is done
	const afterFind = () => {
		if (solutionFrom + solved >= replay.moveInfos.length) return finishPuzzle();
		puzzleTimer = setTimeout(() => {
			solved += 1;
			goTo(solutionFrom + solved);
			if (solutionFrom + solved >= replay.moveInfos.length) finishPuzzle();
		}, 450);
	}
	// A right move wears a green frame on the square it landed on — the wrong
	// move's red one, answered. It is the position's, not the moment's: the
	// board shows it whenever it stands on a move the player found, stepped
	// to as much as just played, and on no other position.
	const FRAME_RIGHT = { class: "marker-frame-right", slice: "markerFrame" };
	let rightSquare = $derived(
		asidePly == null && displayIndex > 0 && foundAs(displayIndex - 1)
			? moveSquares(replay.fens[displayIndex - 1], normalized.moves[displayIndex - 1])?.to ?? null
			: null
	);
	// A wrong move is made all the same, stands for a moment with a red frame
	// on the square it went to, and is then taken back — as Lichess does it.
	let takeBackTimer = null;
	const takeBack = square => {
		const asked = board;
		cmBoard.addMarker(PIECE_MARKER.frameDanger, square);
		clearTimeout(takeBackTimer);
		takeBackTimer = setTimeout(() => {
			if (!cmBoard) return;
			cmBoard.removeMarkers(PIECE_MARKER.frameDanger);
			// only if it is still the same card's board being looked at
			if (asked === board) cmBoard.setPosition(displayFen, true);
		}, 700);
	}
	// set by a castle made by putting the king on its rook, for the length of
	// the event that made it
	let castledOntoRook = false;
	const handlePuzzleInput = event => {
		// the square a piece is lifted from is tinted while it is in the hand,
		// as on Lichess
		if (event.type === INPUT_EVENT_TYPE.moveInputStarted) {
			// the click that castled landed on the rook: it does not pick it up
			if (castledOntoRook) return castledOntoRook = false;
			cmBoard.addMarker(PIECE_MARKER.square, event.squareFrom);
			draggingPiece = true;
			clickMoving = false;
			return true;
		}
		if (event.type === INPUT_EVENT_TYPE.moveInputFinished || event.type === INPUT_EVENT_TYPE.moveInputCanceled) {
			cmBoard.removeMarkers(PIECE_MARKER.square);
			endPieceInHand(event.squareTo);
			return;
		}
		if (event.type !== INPUT_EVENT_TYPE.validateMoveInput) return;
		// the drop itself clears it: a right move ends the board's turn to
		// take input, and the "finished" that would clear it never arrives
		cmBoard.removeMarkers(PIECE_MARKER.square);
		const byClick = clickMoving;
		endPieceInHand(event.squareTo);
		const at = solutionFrom + solved;
		const made = tryMove(replay.fens[at], replay.moveInfos[at].san, event.squareFrom, event.squareTo);
		// a drop that is no legal move goes back without a word: only a
		// real move that is not the answer is a miss
		if (!made) return false;
		// The king put on its own rook castles. The board is told no — left to
		// make the move itself it would stand the king on the rook's square —
		// and the castled position is drawn from here: at once after a drag,
		// slid into after a click, as any clicked move is.
		const ontoRook = made.to !== event.squareTo;
		if (ontoRook) {
			castledOntoRook = true;
			setTimeout(() => { castledOntoRook = false; }, 0);
		}
		if (!made.right) {
			missed = true;
			// it is a move made, and sounds like one
			playMoveSound(made.san);
			// after the board has put the king back, which it does on a no
			if (ontoRook) queueMicrotask(() => cmBoard?.setPosition(made.after, byClick));
			takeBack(made.to);
			return !ontoRook;
		}
		finds = { ...finds, [at]: missed ? "late" : "clean" };
		missed = false;
		playMoveSound(made.san);
		if (!made.theMove) {
			// a mate the line does not have: won all the same. The board is put
			// back on the line's own position as the card turns.
			const clean = markDone() === "clean";
			puzzleTimer = setTimeout(() => { snapTo(displayFen); onSolved?.(clean); }, 0);
			return !ontoRook;
		}
		if (ontoRook && byClick) stepping = true;
		solved += 1;
		currentIndex = at + 1;
		afterFind();
		return !ontoRook;
	}
	// the pieces can be moved exactly while a move is awaited: the puzzle's
	// next, or the next of an aside being recorded
	let inputMode = $derived(awaiting ? "puzzle" : recordingOn ? "record" : null);
	let inputOn = null;
	$effect(() => {
		const mode = inputMode;
		if (!cmBoard || mode === inputOn) return;
		if (inputOn) {
			cmBoard.removeMarkers(PIECE_MARKER.square);
			cmBoard.disableMoveInput();
			draggingPiece = false;
			clickMoving = false;
			hoverPiece = false;
		}
		if (mode === "puzzle") cmBoard.enableMoveInput(handlePuzzleInput, solver);
		if (mode === "record") cmBoard.enableMoveInput(handleRecordInput);
		inputOn = mode;
	});
	// the side whose pieces move: the puzzle's solver, or whoever is to move
	// in a position being recorded on
	let mover = $derived(inputMode === "record" ? displayFen?.split(" ")[1] : solver);

	// A move recorded: legal from the position on show, for the side to move,
	// and handed to the panel, whose field then plays it back here. A pawn
	// reaching the last rank asks for its piece first.
	let pendingPromotion = null;
	const recordMove = san => {
		playMoveSound(san);
		if (recordAt) recording?.onMove?.(san, recordAt);
	}
	const handleRecordInput = event => {
		if (event.type === INPUT_EVENT_TYPE.moveInputStarted) {
			if (castledOntoRook) return castledOntoRook = false;
			if (!movablePieceAt(event.squareFrom)) return false;
			cmBoard.addMarker(PIECE_MARKER.square, event.squareFrom);
			draggingPiece = true;
			clickMoving = false;
			return true;
		}
		if (event.type === INPUT_EVENT_TYPE.moveInputCanceled) {
			cmBoard.removeMarkers(PIECE_MARKER.square);
			endPieceInHand(event.squareTo);
			return;
		}
		if (event.type === INPUT_EVENT_TYPE.moveInputFinished) {
			cmBoard.removeMarkers(PIECE_MARKER.square);
			endPieceInHand(event.squareTo);
			const promotion = pendingPromotion;
			pendingPromotion = null;
			if (!event.legalMove || !promotion) return;
			const from = displayFen;
			cmBoard.showPromotionDialog(promotion.to, promotion.color, result => {
				if (result?.type !== PROMOTION_DIALOG_RESULT_TYPE.pieceSelected) return snapTo(from);
				try {
					recordMove(looseChess(from).move({ from: promotion.from, to: promotion.to, promotion: result.piece.charAt(1) }).san);
				} catch {
					snapTo(from);
				}
			});
			return;
		}
		if (event.type !== INPUT_EVENT_TYPE.validateMoveInput) return;
		cmBoard.removeMarkers(PIECE_MARKER.square);
		endPieceInHand(event.squareTo);
		pendingPromotion = null;
		const chess = looseChess(displayFen);
		const to = castleSquare(chess, event.squareFrom, event.squareTo);
		let move;
		try {
			move = chess.move({ from: event.squareFrom, to, promotion: "q" });
		} catch {
			return false;
		}
		if (move.promotion) {
			pendingPromotion = { from: move.from, to: move.to, color: move.color };
			return true;
		}
		// the king put on its own rook castles: the board is told no, and the
		// castled position comes back from the panel
		if (to !== event.squareTo) {
			castledOntoRook = true;
			setTimeout(() => { castledOntoRook = false; }, 0);
			queueMicrotask(() => recordMove(move.san));
			return false;
		}
		recordMove(move.san);
		return true;
	}

	// the editor's cursors: open hand over a piece that can be moved, closed
	// hand while one is dragged, pointer while a click-picked piece awaits
	// its square, default everywhere else
	let hoverPiece = $state(false);
	let draggingPiece = $state(false);
	let clickMoving = $state(false);
	$effect(() => {
		if (!draggingPiece) return;
		document.body.classList.add("piece-grabbing");
		return () => document.body.classList.remove("piece-grabbing");
	});
	const movablePieceAt = square => !!(square && inputOn && cmBoard.getPiece(square)?.[0] === mover);
	const endPieceInHand = square => {
		draggingPiece = false;
		clickMoving = false;
		// the position commits after the event: read the drop square then
		setTimeout(() => { if (cmBoard) hoverPiece = movablePieceAt(square); }, 0);
	}
	// pointerup (the library's finish/cancel path) always precedes mouseup, so
	// a press that ends with the piece still in hand was a click-pick
	const handleBoardMouseUp = () => {
		if (draggingPiece) {
			draggingPiece = false;
			clickMoving = true;
		}
	}
	const handleBoardHoverCursor = e => {
		hoverPiece = movablePieceAt(e.target.closest?.("[data-square]")?.getAttribute("data-square"));
	}
	const clearHoverCursor = () => { hoverPiece = false; }

	// where the end-of-game marks sit: the top right corner of each marked
	// king's square, measured off the drawn board (and again whenever the
	// board resizes)
	let endBadges = $state([]);
	const placeEndBadges = () => {
		const frame = wrapperElement?.getBoundingClientRect();
		endBadges = !frame || !gameEnd ? [] : gameEnd.squares.flatMap(sq => {
			const square = chessboardElement?.querySelector(`[data-square="${sq}"]`);
			if (!square) return [];
			const box = square.getBoundingClientRect();
			return [{ kind: gameEnd.kind, left: box.right - frame.left, top: box.top - frame.top, size: box.width }];
		});
	}

	let chessboardElement = $state();
	let cmBoard = $state();
	let renderedBoard = null;

	// the position on the board: the aside's, while one is being followed
	let displayFen = $derived(
		(asidePly != null ? asideReplay?.fens[asidePly] : null) ?? positions[displayIndex]
	);

	// The move that led to a position, shown as Lichess shows a last move: its
	// two squares under one translucent tint, which reads lighter on a light
	// square and darker on a dark one. The position the board opens on always
	// has it — it says what was just played in the position the card asks
	// about. Whether every other position stepped to has it too, or no
	// position at all, is the profile's choice ("Highlight last move"). A
	// line's first position has no move behind it, and no tint.
	const LAST_MOVE = { class: "marker-last-move", slice: "markerSquare" };
	// the line's positions up to the one on screen, an aside's included
	let shownHistory = $derived(
		asidePly != null && asideReplay
			? [...replay.fens.slice(0, following.from), ...asideReplay.fens.slice(0, asidePly + 1)]
			: positions.slice(0, displayIndex + 1)
	);
	const repetitionKey = fen => {
		try { return new Chess(possibleCastling(fen)).fen().split(" ").slice(0, 4).join(" "); } catch { return null; }
	}
	// How the game ended in the position on screen, as Lichess marks it: a
	// red "#" on the mated king, and a blue "=" on both kings on a draw.
	// null for any other position, and for one chess.js cannot judge (a
	// free-form setup).
	let gameEnd = $derived.by(() => {
		try {
			const chess = new Chess(possibleCastling(displayFen));
			const kings = {};
			for (const rank of chess.board())
				for (const piece of rank)
					if (piece?.type === "k") kings[piece.color] = piece.square;
			const both = [kings.w, kings.b];
			if (chess.isCheckmate()) return { kind: "mate", squares: [kings[chess.turn()]] };
			if (chess.isStalemate() || chess.isInsufficientMaterial() || chess.isDrawByFiftyMoves()) return { kind: "draw", squares: both };
			const key = repetitionKey(displayFen);
			if (shownHistory.filter(fen => repetitionKey(fen) === key).length >= 3) return { kind: "draw", squares: both };
		} catch { /* not a position chess.js holds */ }
		return null;
	});
	let everyMove = $derived(!!boardPrefs().highlightEveryMove);
	let tintsMoves = $derived(boardPrefs().highlightLastMove !== false);
	let lastMove = $derived.by(() => {
		if (!tintsMoves) return null;
		if (asidePly != null) {
			// an aside's first move is tinted as the move a board opens on is:
			// the board arrives on it without having shown it played
			if (!(everyMove || asidePly === following.start) || !asideReplay) return null;
			if (asidePly > 0) return moveSquares(asideReplay.fens[asidePly - 1], following.moves[asidePly - 1]);
			// its ply 0 is the line's own position it branches at
			return following.from > 0 ? moveSquares(replay.fens[following.from - 1], normalized.moves[following.from - 1]) : null;
		}
		if (displayIndex === 0 || !(everyMove || displayIndex === openAt)) return null;
		return moveSquares(replay.fens[displayIndex - 1], normalized.moves[displayIndex - 1]);
	});

	// the question's annotations always show, and on reveal the solution
	// layer's add to them; an aside's positions are the text's, and carry none
	// of the line's own marks
	let frontAnnotation = $derived(asidePly != null ? null : normalized.annotations[displayIndex]);
	let backAnnotation = $derived(asidePly != null || !revealed ? null : normalized.solutionAnnotations[displayIndex]);

	// Lichess's analysis board (engine and opening explorer) in a new tab, seen
	// from the side this board is. It is handed the moves, not just the
	// position — the line as far as the card shows it, or the aside being
	// followed — and opened on the move the board stands on, so the game can
	// be stepped through there too. Lichess reads the moves as PGN from the
	// address, where a "+" is a space: the check marks go, and nothing is lost.
	// A line with a move PGN cannot write (one recorded off-turn or by
	// coordinates) is handed over as the position alone, as is anything too
	// long for the address.
	const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
	let analysisUrl = $derived.by(() => {
		const color = normalized.orientation === "b" ? "?color=black" : "";
		const position = `https://lichess.org/analysis/${displayFen.replaceAll(" ", "_")}${color}`;
		const line = following && asidePly != null
			? [...normalized.moves.slice(0, following.from), ...following.moves]
			: normalized.moves.slice(0, visiblePlies);
		const ply = following && asidePly != null ? following.from + asidePly : displayIndex;
		if (line.length === 0 || replay.moveInfos.length < normalized.moves.length
			|| line.some(san => !/^[KQRBNa-hO][\w=+#-]*$/.test(san) || /^[a-h][1-8]-/.test(san))) return position;
		const start = normalized.fen === START_FEN ? "" : `[FEN "${normalized.fen}"] `;
		const pgn = encodeURIComponent(start + line.map(san => san.replace(/[+#]/g, "")).join(" ")).replaceAll("%20", "_");
		return pgn.length > 4500 ? position : `https://lichess.org/analysis/pgn/${pgn}${color}#${ply}`;
	});
	let playUrl = $derived(isPositionFinished(displayFen) ? null
		: `https://lichess.org/?fen=${encodeURIComponent(displayFen)}&color=${normalized.orientation === "b" ? "black" : "white"}#ai`);

	// Everything that is not a step arrives at once: the position is written
	// into the board and drawn in the very frame the rest of the card changed
	// in. setPosition() cannot do that — even a duration-0 change goes through
	// cm-chessboard's animation queue, which holds the previous card's pieces
	// on screen for a frame or two and then slides them into place. That lag,
	// against text and layout that swapped instantly, is the shuffle.
	// Enqueued all the same: the queue is empty in the ordinary case and runs
	// this synchronously, and when a step is still in flight it keeps our
	// draw after the one that animation ends with, which would otherwise
	// paint the old card's position over the new one.
	const snapTo = fen => {
		cmBoard.state.position.setFen(fen);
		cmBoard.positionAnimationsQueue.enqueue(() => {
			if (cmBoard.view) cmBoard.view.redrawPieces();
			return Promise.resolve();
		});
	}

	$effect(() => {
		const fen = displayFen;
		const front = frontAnnotation;
		const back = backAnnotation;
		void lastMove; void gameEnd; void rightSquare;
		if (!cmBoard) return;
		// Only a step animates, and only within the board it stepped on: study
		// and browse reuse this component across cards, and tweening one
		// card's position into the next card's reads as the pieces shuffling
		// around rather than a new card arriving.
		const stepped = stepping && renderedBoard === normalized;
		if (cmBoard.getOrientation() !== normalized.orientation) {
			// not setOrientation(): its queued board-turn ritual (empty the
			// board, flip, refill) runs even "un-animated", and on a card swap
			// it plays out as the old pieces shuffling around before the new
			// card lands. Here orientation only ever changes because a
			// different board swapped in — a fact of the new diagram, not a
			// change to watch — so write it and redraw in place. The pieces
			// follow from the snap below, in the same frame.
			cmBoard.state.orientation = normalized.orientation;
			cmBoard.view.redrawBoard();
		}
		if (stepped) cmBoard.setPosition(fen, true);
		else snapTo(fen);
		stepping = false;
		renderedBoard = normalized;
		showAnnotations(cmBoard, front, back, backDots);
		placeEndBadges();
		cmBoard.removeMarkers(FRAME_RIGHT);
		if (rightSquare) cmBoard.addMarker(FRAME_RIGHT, rightSquare);
		cmBoard.removeMarkers(LAST_MOVE);
		if (lastMove) {
			cmBoard.addMarker(LAST_MOVE, lastMove.from);
			cmBoard.addMarker(LAST_MOVE, lastMove.to);
		}
	})

	onMount(() => {
		cmBoard = withSpriteCache(boardPrefs().pieceSet, () => new Chessboard(chessboardElement, {
			position: displayFen,
			orientation: normalized.orientation,
			assetsUrl: "/chessboard-assets/", // wherever you copied the assets folder to, could also be in the node_modules folder
			style: boardStyleProps(boardPrefs()),
			// autoMarkers off: no corner frames on the squares of a move being
			// made; the square the piece is lifted from is tinted instead
			extensions: [{ class: LayeredArrows }, { class: Markers, props: { autoMarkers: null } }, { class: PromotionDialog }]
		}))
		// cm-chessboard sizes its inner box to whole pixels inside our
		// fractional-width container; --board-px lets the bar below and the
		// move line match the board's real rendered width exactly.
		// offsetWidth, not getBoundingClientRect: a board mounting mid
		// flip-animation is scaled, and rect widths include transforms — the
		// too-wide measurement would stick (no further layout resize fires
		// the observer). The outer element is observed as well, so a cell
		// resize re-measures even if cm-chessboard replaces the inner box.
		const syncWidth = () => {
			wrapperElement.style.setProperty(
				"--board-px", chessboardElement.firstElementChild.offsetWidth + "px"
			);
			placeEndBadges();
		};
		syncWidth();
		const resizeObserver = new ResizeObserver(syncWidth);
		resizeObserver.observe(chessboardElement.firstElementChild);
		resizeObserver.observe(chessboardElement);
		chessboardElement.addEventListener("wheel", handleWheel, { passive: false });
		chessboardElement.addEventListener("mouseup", handleBoardMouseUp);
		chessboardElement.addEventListener("mousemove", handleBoardHoverCursor);
		chessboardElement.addEventListener("mouseleave", clearHoverCursor);
		return () => {
			chessboardElement.removeEventListener("wheel", handleWheel);
			chessboardElement.removeEventListener("mouseup", handleBoardMouseUp);
			chessboardElement.removeEventListener("mousemove", handleBoardHoverCursor);
			chessboardElement.removeEventListener("mouseleave", clearHoverCursor);
			resizeObserver.disconnect();
			clearTimeout(takeBackTimer);
			cmBoard.destroy();
		};
	})

	// stepping forward sounds the move being made, stepping back the move
	// being unmade (both are the move crossed between the two positions)
	const goTo = index => {
		if (index !== displayIndex) {
			const crossed = index > displayIndex ? index - 1 : displayIndex - 1;
			playMoveSound(replay.moveInfos[crossed]?.san);
			stepping = true;
		}
		currentIndex = index;
	}
	// a click in the list is a jump, not a step: it can cross a dozen moves,
	// so the board snaps to that position and nothing is sounded
	const jumpTo = index => {
		asidePly = null;
		currentIndex = index;
	}
	// the same two, inside an aside. It steps back as far as the position
	// before the first move the text writes — its own start position, with no
	// move to mark, as the board's start has none. The arrows keep to the line
	// the text wrote, and Shift+arrows (stepLine) are what move between it and
	// the board's own.
	let asideStart = $derived((following?.start ?? 1) - 1);
	const stepAside = ply => {
		playMoveSound(asideMoves[ply > asidePly ? ply - 1 : asidePly - 1]?.san);
		stepping = true;
		asidePly = ply;
	}
	// An aside is a dead end both ways: its last move is the last thing the
	// text claimed, and its start is the position its first move is played in.
	let atLineStart = $derived(asidePly != null ? asidePly <= asideStart : displayIndex === 0);
	let atLineEnd = $derived(
		asidePly != null ? asidePly >= asideMoves.length : displayIndex === positions.length - 1
	);
	const previous = () => {
		if (asidePly != null) {
			if (asidePly > asideStart) stepAside(asidePly - 1);
			return;
		}
		if (displayIndex > 0) goTo(displayIndex - 1);
	}
	const next = () => {
		if (asidePly != null) {
			if (asidePly < asideMoves.length) stepAside(asidePly + 1);
			return;
		}
		if (displayIndex < positions.length - 1) goTo(displayIndex + 1);
	}
	// Up/Down: either end of whichever line the board is on
	const jumpToEnd = end => {
		if (asidePly != null) asidePly = end ? asideMoves.length : asideStart;
		else jumpTo(end ? positions.length - 1 : 0);
	}

	let wrapperElement = $state();

	// note for the responsive pass: on touch there is no wheel/keyboard, so
	// tap zones on the board halves may come back for touch input only —
	// desktop clicks stay reserved for future piece interaction on cards

	// scroll steps through the moves (lichess-style); deltas accumulate so
	// trackpads don't fire a step per micro-tick, and page scroll is always
	// swallowed over a board with moves. Attached manually: svelte's wheel
	// handlers are passive, which forbids preventDefault.
	// Focus taken by a click or a scroll must not draw the keyboard ring:
	// Chrome counts a programmatic focus() as :focus-visible whenever the last
	// input was a key, so switching tabs with s/b and then scrolling a board
	// would light it up. The flag lasts as long as the focus does — stepping
	// through moves with the arrows is not a new arrival — and only clears on
	// blur, so the ring belongs to focus that arrived by tabbing.
	let pointerFocus = $state(false);
	const takeFocus = () => {
		// inEditor: the text editor keeps the keyboard. A board living in a
		// document is not a focus stop — taking focus here blurs ProseMirror,
		// which greys the menu bar and hands bare letters back to the deck's
		// tab shortcuts instead of typing them. Stepping still works (the
		// buttons and the wheel never needed focus), and the arrows belong to
		// the virtual board caret.
		if (inEditor) return;
		pointerFocus = true;
		wrapperElement.focus({ preventScroll: true });
	}

	// The active card's first board takes focus as its card arrives (study's
	// current card, the Browse preview), so ←/→ step the moves without a
	// click first. Never off a field being typed in, and quietly: an arrival
	// the user did not tab to draws no keyboard ring, like takeFocus above.
	$effect(() => {
		void normalized;
		if (!autoFocus || !takesKeys || !wrapperElement) return;
		const active = document.activeElement;
		if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.tagName === "SELECT" || active.isContentEditable)) return;
		pointerFocus = true;
		wrapperElement.focus({ preventScroll: true });
	});

	let wheelAcc = 0;
	let lastWheel = 0;
	const handleWheel = e => {
		if (!hasMoves) return;
		e.preventDefault();
		// the gesture takes the board over, so hand it the keyboard too:
		// stepping on can continue with the arrow keys, as after a click
		takeFocus();
		const now = performance.now();
		if (now - lastWheel > 250) wheelAcc = 0;
		lastWheel = now;
		wheelAcc += e.deltaY;
		if (wheelAcc > 40) {
			next();
			wheelAcc = 0;
		} else if (wheelAcc < -40) {
			previous();
			wheelAcc = 0;
		}
	}

	// --- the front/back boundary marker ---
	// solutionFrom is a gap in the move line: the ply the back begins at, or
	// null for a line that is all front — which IS the gap past the last
	// move, where the marker rests. Hosts that can commit the change (the
	// card editors, via onSolutionFromChange) make it draggable along the
	// line; everywhere else it is the read-only "Back:" divider it has always
	// been, drawn only where a boundary exists.
	let moveLineEl = $state();
	let dragGap = $state(null);
	const splitEditable = $derived(!!onSolutionFromChange && authorView && lineMoves.length > 0);
	const shownGap = $derived(dragGap ?? solutionFrom ?? lineMoves.length);
	// It is there from the first answer move played on a puzzle, too, not
	// only once the card is turned: put in afterwards, it widened the pair it
	// stands in and sent it onto the next row under the player's eyes.
	const markerAt = g => (authorView || solved > 0) && (splitEditable ? shownGap === g : solutionFrom === g);

	// The moves' boxes, measured. Frozen for the length of a drag: the marker
	// takes room in the line, so every gap it lands on pushes the moves after
	// it along — measured live, that shift moves the next gap under the
	// cursor and the marker runs away down the line on its own.
	let dragRects = null;
	const moveRects = () => dragRects
		?? [...(moveLineEl?.querySelectorAll(".move-btn") ?? [])].map(btn => btn.getBoundingClientRect());

	// the gap nearest a point: the move whose box is closest, taken on the
	// side the point falls. Distance to the box (not to its centre) picks the
	// right move on a wrapped line, where rows sit far apart vertically.
	const gapNearest = (x, y) => {
		const rects = moveRects();
		let best = null;
		let bestDist = Infinity;
		rects.forEach((r, i) => {
			const dx = Math.max(r.left - x, 0, x - r.right);
			const dy = Math.max(r.top - y, 0, y - r.bottom);
			const dist = dx * dx + dy * dy;
			if (dist < bestDist) {
				bestDist = dist;
				best = { i, r };
			}
		});
		if (!best) return lineMoves.length;
		return x > best.r.left + best.r.width / 2 ? best.i + 1 : best.i;
	}

	// How far a click may sit from a move and still be meant for it. The line
	// runs the board's full width, so most of it is empty air past the last
	// move — and a click out there was landing on the nearest move, which is
	// always the last one. Placing the boundary is aiming at a gap between two
	// moves, and that is never far from both.
	const GAP_REACH = 14;
	const nearAMove = (x, y) => moveRects().some(r =>
		Math.max(r.left - x, 0, x - r.right) <= GAP_REACH
			&& Math.max(r.top - y, 0, y - r.bottom) <= GAP_REACH
	);

	// the gap past the last move means "nothing is back yet"
	const commitGap = gap => onSolutionFromChange?.(gap >= lineMoves.length ? null : gap);

	// Direct listeners, not onmousedown/onclick: svelte delegates both from
	// the app root, and inside the editor the press is stopped short of it
	// (the board island's own press guards) — the line never heard its own
	// clicks.
	const listen = (el, type, handler) => {
		el.addEventListener(type, handler);
		return { destroy: () => el.removeEventListener(type, handler) };
	}
	const markerHandle = el => listen(el, "mousedown", startMarkerDrag);
	const lineHandle = el => listen(el, "click", handleLineClick);

	const startMarkerDrag = e => {
		if (!splitEditable || e.button !== 0) return;
		e.preventDefault();
		e.stopPropagation();
		dragRects = moveRects();
		dragGap = shownGap;
		let moved = false;
		const move = ev => {
			moved = true;
			dragGap = gapNearest(ev.clientX, ev.clientY);
		};
		const up = () => {
			window.removeEventListener("mousemove", move);
			window.removeEventListener("mouseup", up);
			const gap = dragGap;
			dragGap = null;
			dragRects = null;
			if (moved) {
				// the release lands on a move button as often as not, and its
				// click would step the board; the drag was the whole gesture
				window.addEventListener("click", ev => { ev.preventDefault(); ev.stopPropagation() }, { capture: true, once: true });
				commitGap(gap);
			}
		};
		window.addEventListener("mousemove", move);
		window.addEventListener("mouseup", up);
	}

	// a click on the line's own space (between pairs, or the run past the
	// last move) drops the marker at the nearest gap; clicks on the moves
	// themselves keep stepping the board
	const handleLineClick = e => {
		if (!splitEditable || e.target.closest("button, .back-divider")) return;
		// the empty run of line past the last move belongs to nothing: a click
		// there moved the boundary to the end, and the board with it
		if (!nearAMove(e.clientX, e.clientY)) return;
		commitGap(gapNearest(e.clientX, e.clientY));
	}

	// Shift+arrows walk the text's lines as one more line each: the next (or
	// previous) one opens where it was left, or on its first move the first
	// time — and past either end the board is back on its own line, at the
	// ply it stood on when it left. A board with no moves of its own has no
	// line to be back on: they go round to the other end. Jumps, like a
	// click on the text, so unsounded.
	let lineReturn = null;
	const stepLine = dir => {
		const all = (lines?.() ?? []).filter(({ from, moves }) =>
			from <= visiblePlies
			&& replayMoves({ fen: replay.fens[from], moves }).moveInfos.length === moves.length);
		if (all.length === 0) return;
		const current = asidePly != null && following
			? all.findIndex(l => l.from === following.from && l.moves.join(" ") === following.moves.join(" "))
			: -1;
		if (current === -1) lineReturn = displayIndex;
		const target = current === -1 ? (dir > 0 ? 0 : all.length - 1) : current + dir;
		if ((target < 0 || target >= all.length) && positions.length === 1) {
			resumeLine(all[(target + all.length) % all.length]);
			return;
		}
		if (target < 0 || target >= all.length) {
			following = null;
			asidePly = null;
			currentIndex = lineReturn ?? displayIndex;
			return;
		}
		resumeLine(all[target]);
	}
	const resumeLine = line => {
		const left = linePlies.get(lineKey(line));
		followAside(left == null ? { ...line, at: line.start } : { ...line, at: left, resume: true });
	}

	// only reached outside an editor (inEditor boards take no focus, so the
	// arrows are the document's — the virtual board caret's — throughout)
	const handleKeyDown = e => {
		if (e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
			e.preventDefault();
			stepLine(e.key === "ArrowRight" ? 1 : -1);
		} else if (e.key === "ArrowLeft") {
			e.preventDefault();
			previous();
		} else if (e.key === "ArrowRight") {
			e.preventDefault();
			next();
		} else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
			// lichess's jump to either end of the line: both are jumps, not
			// steps, so neither is sounded or animated. With a modifier they
			// are the page's (Ctrl+Up/Down walk the Browse tab's list).
			e.preventDefault();
			jumpToEnd(e.key === "ArrowDown");
		}
	}

	$effect(() => {
		if (!autoFocus || !wrapperElement) return;
		const el = wrapperElement;
		autoBoards.add(el);
		return () => autoBoards.delete(el);
	});

	const handleStrayArrow = e => {
		if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
		if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || modalState.current) return;
		if (!wrapperElement || strayArrowBoard() !== wrapperElement) return;
		if (e.target.isContentEditable || e.target.closest?.(ARROW_OWNERS)) return;
		takeFocus();
		handleKeyDown(e);
	}
</script>

<svelte:window onkeydown={handleStrayArrow} />

{#snippet pairs(list, live)}
	{#each list as pair}
		<span class="move-pair">
			<!-- the boundary marker precedes the pair number when the
			     back starts the pair ("Back: 2 e4"), and sits between
			     the moves when it starts mid-pair ("2 e4 Back: e5") -->
			{#if markerAt(pair.moves[0]?.index)}{@render backMarker()}{/if}
			<span class="move-number">{pair.number}</span>
			{#each pair.moves as move, moveIndex}
				{#if moveIndex > 0 && markerAt(move.index)}{@render backMarker()}{/if}
				<button
					class="move-btn"
					class:current={live && asidePly == null && displayIndex === move.index + 1}
					class:found={live && foundAs(move.index) === "clean"}
					class:found-late={live && foundAs(move.index) === "late"}
					class:opens-here={inEditor && openAt === move.index + 1}
					disabled={authorView && !revealed && solutionFrom != null && move.index >= solutionFrom}
					onclick={() => jumpTo(move.index + 1)}
				>
					{pair.ellipsis && moveIndex === 0 ? "…" + move.san : move.san}
				</button>
			{/each}
		</span>
	{/each}
{/snippet}

<!-- the fold mark: a bar with a dot above and below, drawn rather than typed,
     so its width and weight are the app's and not the font's -->
{#snippet foldIcon()}
	<svg class="fold-icon" viewBox="0 0 16 16" aria-hidden="true">
		<path d="M3.5 8 H12.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" fill="none" />
		<circle cx="8" cy="3.8" r="1.1" fill="currentColor" />
		<circle cx="8" cy="12.2" r="1.1" fill="currentColor" />
	</svg>
{/snippet}

{#snippet backMarker()}
	<!-- svelte-ignore a11y_no_static_element_interactions -- pointer-only drag; the divider is a label, not a control, wherever it cannot move -->
	<span
		class="back-divider"
		class:draggable={splitEditable}
		class:resting={splitEditable && shownGap === lineMoves.length}
		class:dragging={dragGap != null}
		use:markerHandle
	>Back:</span>
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events -->
<div
	style="min-width: {minWidth}"
	class="board-wrapper"
	class:pointer-focus={pointerFocus}
	onblur={() => {
		// a window switch blurs the focused element too, and the return
		// refocuses it as a keyboard arrival — that round trip must not
		// surrender the flag, or coming back to the browser draws the ring.
		// A blur while the document still has focus is a real departure.
		if (document.hasFocus()) pointerFocus = false;
	}}
	bind:this={wrapperElement}
	onfocusin={() => lastBoard = wrapperElement}
	tabindex={takesKeys ? 0 : undefined}
	role="group"
	aria-label={takesKeys ? "Chessboard, use arrow keys to step through moves" : "Chessboard"}
	onkeydown={takesKeys ? handleKeyDown : undefined}
>
	<!-- The strip above every board: its number (when the card has more than
	     one) and the side to move, which takes the number's place on a lone
	     board. Always rendered, at a fixed height, so a board does not shift
	     when the number comes and goes — or when the position is mate or
	     stalemate, where there is no side to move at all. -->
	<div class="board-header">
		{#if number != null}<span class="board-number">{number}</span>{/if}
		{#if !finished}
			<span
				class="side-to-move"
				class:black={blackToMove}
				role="img"
				aria-label={blackToMove ? "Black to move" : "White to move"}
			></span>
		{/if}
		{#if normalized.puzzle}
			<span class="puzzle-tag" class:done={puzzleDone === "clean"} class:missed={anyMiss}>{#if anyMiss}<svg class="done-cross" viewBox="0.4 0.6 9.1 9.1" aria-hidden="true"><path d="M2.4 1.0 C4.6 2.4 7.6 5.6 9.4 9.0 C7.0 6.6 4.0 4.6 1.2 2.9 C0.5 2.4 0.4 1.5 1.0 1.0 C1.4 0.6 2.0 0.7 2.4 1.0 Z M0.9 7.6 C2.6 5.2 5.6 2.4 9.5 0.6 C6.6 3.0 4.2 6.0 2.6 9.0 C2.2 9.6 1.3 9.7 0.8 9.1 C0.4 8.6 0.5 8.0 0.9 7.6 Z" fill="currentColor" /></svg>{:else if puzzleDone}<svg class="done-check" viewBox="1.8 3.3 12.3 9.4" aria-hidden="true"><path d="M2.05 8 C1.9 7.1 2.5 6.75 3 6.75 C3.6 6.75 4 7.15 4.2 7.75 L4.85 9.7 C8 7 11.6 4.3 13.95 3.5 L5.9 11.7 C5.3 12.3 4.6 12.55 4 12.5 C3.6 12.5 3.4 12.3 3.3 12 Z" fill="currentColor" /></svg>{/if}Interactive</span>
		{/if}
		{#if analysis}
			<a class="analysis-link" href={analysisUrl} target="_blank" rel="noopener noreferrer">Analyse</a>
			{#if playUrl}<a class="analysis-link" href={playUrl} target="_blank" rel="noopener noreferrer">Play</a>{/if}
		{/if}
	</div>
	<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -- keyboard stepping lives on the focusable wrapper -->
	<div
		class="board"
		class:black-border={hasBlackBorder(boardPrefs())}
		class:move-recording={!!recording}
		class:flush-bottom={flushBottom}
		class:pointer-squares={clickMoving}
		class:grab-squares={hoverPiece && !clickMoving}
		class:grabbing-squares={draggingPiece}
		bind:this={chessboardElement}
		onclick={takesKeys ? takeFocus : undefined}
	></div>
	{#each endBadges as badge}
		<span
			class="end-badge {badge.kind}"
			role="img"
			aria-label={badge.kind === "mate" ? "Checkmate" : "Draw"}
			style="left: {badge.left}px; top: {badge.top}px; --size: {badge.size * 0.4}px"
		>{#if badge.kind === "mate"}#{:else}<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="4.5" y="6.4" width="11" height="2.6" rx="0.6" fill="white" /><rect x="4.5" y="11" width="11" height="2.6" rx="0.6" fill="white" /></svg>{/if}</span>
	{/each}
	{@render children?.()}
	<!-- an aside is not listed here: the text it was written in is where it
	     reads, and the highlight moves with the board over there. The line
	     still renders while one is being followed, for its step buttons. -->
	{#if lineMoves.length > 0 || following}
		<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -- pointer-only boundary placing; the editor's own controls set it by keyboard -->
		<div class="move-line" class:unplaced={folds && !placed} style:min-height={heldLine ? `${heldHeight}px` : null} bind:this={moveLineEl} use:lineHandle>
			<button
				class="step-btn"
				aria-label="Previous move"
				disabled={atLineStart}
				onclick={previous}
			>‹</button>
			<button
				class="step-btn"
				aria-label="Next move"
				disabled={atLineEnd}
				onclick={next}
			>›</button>
			{#if cutBefore}
				<button class="fold-btn" aria-label="Show the earlier moves" onclick={() => { openedBefore = true; takeFocus(); }}>…</button>
			{:else if openBefore}
				<button class="fold-btn fold-close" aria-label="Hide the earlier moves" onclick={foldBefore}>{@render foldIcon()}</button>
			{/if}
			{@render pairs(shownLine, true)}
			{#if cutAfter}
				<button class="fold-btn" aria-label="Show the later moves" onclick={() => { openedAfter = true; takeFocus(); }}>…</button>
			{:else if openAfter}
				<button class="fold-btn fold-close" aria-label="Hide the later moves" onclick={foldAfter}>{@render foldIcon()}</button>
			{/if}
			<!-- The end spot: a line that is all front. Only while the marker is
			     being dragged there — a board with no boundary says so by
			     showing nothing, and the board's own editor is where one is
			     made from scratch. -->
			{#if splitEditable && dragGap != null && shownGap === lineMoves.length}{@render backMarker()}{/if}
		</div>
		{#if folds}
			<!-- the whole line once more, unseen and untouchable: the widths the
			     two rows are worked out from -->
			<div class="move-measure" aria-hidden="true" inert bind:this={measureEl}>
				<span class="fold-btn">…</span>
				{@render pairs(moveLine, false)}
			</div>
		{/if}
	{:else if heldLine}
		<div style:height="{heldHeight}px"></div>
	{/if}
	{#if heldLine}
		<div class="move-line held-line" aria-hidden="true" inert bind:offsetHeight={heldHeight}>
			<span class="step-btn">‹</span>
			<span class="step-btn">›</span>
			{#each heldLine as pair}
				<span class="move-pair">
					{#if pair.moves[0].index === solutionFrom}<span class="back-divider">Back:</span>{/if}
					<span class="move-number">{pair.number}</span>
					{#each pair.moves as move, i}
						{#if i > 0 && move.index === solutionFrom}<span class="back-divider">Back:</span>{/if}
						<button class="move-btn" tabindex="-1">{pair.ellipsis && i === 0 ? "…" + move.san : move.san}</button>
					{/each}
				</span>
			{/each}
		</div>
	{/if}
</div>

<style>
	/* The border lives on cm-chessboard's whole-pixel inner box (not on this
	   fractional-width container), so the frame hugs the board exactly and
	   --board-px (measured on that box, border included) gives the bar and
	   move line the same outer width. The dark background makes any svg
	   rasterization slack at fractional zoom read as border, not white. */
	.board.black-border > :global(div) {
		border: 2px solid #404040;
		background-color: #404040;
		border-radius: 2px;
	}
	.board.flush-bottom > :global(div) {
		border-radius: 2px 2px 0 0;
	}
	/* a flush bar below overlaps 2px (CardSideEditor); widen the bottom
	   border so 2px stay visible, matching the other sides */
	.board.black-border.flush-bottom > :global(div) {
		border-bottom-width: 4px;
	}
	/* recording moves for the "Insert moves" panel: the black border turns
	   the app's blue at twice its 2px, square-cornered, the extra 2px a ring
	   outside it, so the squares stay put. Above the bar: at the bottom the
	   4px border stands over its top, so the ring stays off it. */
	.board.move-recording {
		position: relative;
		z-index: 1;
	}
	.board.move-recording > :global(div) {
		border-color: var(--accent);
		border-radius: 0;
		background-color: var(--accent);
		box-shadow: 0 0 0 2px var(--accent);
		clip-path: inset(-2px -2px 0 -2px);
	}
	.board.move-recording:not(.black-border) > :global(div) {
		box-shadow: 0 0 0 4px var(--accent);
		clip-path: inset(-4px -4px 0 -4px);
	}
	/* Containment breaks a sizing feedback loop: the rendered svg and the
	   --board-px-wide bar/move line all have fixed pixel widths, which would
	   otherwise feed the surrounding cell's min-content — locking the cell
	   at whatever width the board once rendered at (the cell then never
	   shrinks, the board never re-renders smaller, and the drag shadow's
	   correct size mismatches the real one, making drops snap dirty). With
	   inline-size containment the cell sizes the board, never the reverse. */
	/* The ring belongs to Tab arrivals alone. Every other way focus lands on
	   a board — a click, a scroll, the active card's auto-focus on switches
	   and reveals — sets pointer-focus first, and this rule (out-weighing
	   the ring rule below) keeps those arrivals quiet. */
	.board-wrapper.pointer-focus:focus-visible {
		outline: none;
	}
	.board-wrapper {
		/* the line's measuring copy is placed against it */
		position: relative;
		display: flex;
		flex-direction: column;
		contain: inline-size;
	}
	/* center the whole-pixel board box, and give everything below it (the
	   slotted FEN/Duplicate/Edit bar, the move line) that exact width so
	   edges align instead of the bar overhanging the board */
	.board > :global(div) {
		margin: 0 auto;
	}
	/* the strip shares the board's exact width, so the number sits over the
	   board's left edge rather than the cell's */
	.board-header {
		display: flex;
		align-items: center;
		gap: 7px;
		/* the number's line box: held even when there is no number, so a board
		   sits at the same height whether or not the card numbers its boards */
		min-height: 1.26rem;
		margin-bottom: 2px;
		width: var(--board-px, 100%);
		max-width: 100%;
		margin-left: auto;
		margin-right: auto;
		padding-left: 6px;
		box-sizing: border-box;
	}
	/* the side to move, as a piece-coloured square: no wording to translate,
	   and it reads at a glance beside the number */
	.side-to-move {
		/* whole pixels, not rem: at a fractional size the border rasterizes
		   thicker on two sides and the square reads as a rectangle */
		width: 14px;
		height: 14px;
		background: white;
		/* the border carries the white square — without it the square would
		   vanish into the card surface — so it is drawn, not hinted at */
		border: 1px solid #262626;
		box-sizing: border-box;
	}
	.side-to-move.black {
		background: #262626;
	}
	/* out at the header's far end, quiet until pointed at: it leaves the card
	   rather than acting on it */
	/* says the board is one to be played, wherever the board is shown */
	/* a filled tag: grey while the puzzle is still to be played, red with a
	   cross from the first wrong move on, green with the check when the line
	   is played through without one */
	.puzzle-tag {
		--tag-colour: #757575;
		display: inline-flex;
		align-items: center;
		gap: 5px;
		font-size: 0.8rem;
		line-height: 1.3;
		padding: 0 7px;
		border-radius: 3px;
		background-color: var(--tag-colour);
		color: white;
	}
	.puzzle-tag.done,
	.puzzle-tag.missed {
		/* the same room either side of what it holds */
		padding: 0 7px 0 6px;
	}
	/* drawn to its own edges: the box around it is the mark and nothing
	   more, so the tag's padding is what stands either side of it */
	/* a brush-stroke tick: a short rounded stem, a long rising tail to a
	   point; drawn to its own edges, in the tag's white */
	.done-check {
		width: 1.05em;
		height: 0.8em;
		flex: none;
	}
	/* its cross, for a wrong move: two strokes of the same brush, each from
	   a round head to a point */
	.done-cross {
		width: 0.8em;
		height: 0.8em;
		flex: none;
	}
	.puzzle-tag.done {
		--tag-colour: #2e9e5b;
	}
	.puzzle-tag.missed {
		--tag-colour: #c0392b;
	}
	/* the end-of-game marks, as Lichess has them: a disc in the top right
	   corner of the king's square, red for the mated king, blue on a draw */
	.end-badge {
		--badge-colour: #b71c1c;
		position: absolute;
		z-index: 1;
		width: var(--size);
		height: var(--size);
		/* inside the square, a hair off its top and right edges */
		transform: translate(-106%, 6%);
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 50%;
		background-color: var(--badge-colour);
		box-shadow: rgba(0, 0, 0, 0.3) 0 1px 3px;
		color: white;
		font-size: calc(var(--size) * 0.72);
		font-weight: 700;
		line-height: 1;
		pointer-events: none;
		user-select: none;
	}
	.end-badge.draw {
		--badge-colour: #82c2ef;
	}
	.end-badge svg {
		width: 80%;
		height: 80%;
	}
	.analysis-link {
		margin-left: auto;
		padding: 0 6px;
		border-radius: 3px;
		font-size: 0.8rem;
		line-height: 1.3;
		color: rgba(0, 0, 0, 0.55);
		text-decoration: none;
		transition: transform 80ms ease-out;
	}
	.analysis-link + .analysis-link {
		margin-left: -4px;
	}
	.analysis-link:hover {
		background-color: #ebebeb;
		color: black;
		transform: translateY(-1px);
	}
	.analysis-link:active {
		transform: none;
	}
	.board-wrapper > :global(.button-row),
	.board-wrapper > .move-line {
		width: var(--board-px, 100%);
		/* a stale-wide --board-px (measured mid-transition) must never widen
		   the row past the wrapper; the observer corrects it a frame later */
		max-width: 100%;
		box-sizing: border-box;
		margin-left: auto;
		margin-right: auto;
	}
	.board-wrapper:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
	/* quiet step controls heading the move line; the ends fade out rather
	   than disappear, so the line never shifts */
	.step-btn {
		border: none;
		background-color: transparent;
		border-radius: 3px;
		padding: 0 8px 2px 8px;
		font-size: 1.3rem;
		line-height: 1;
		color: rgba(0, 0, 0, 0.55);
		cursor: pointer;
		user-select: none;
	}
	.step-btn:last-of-type {
		margin-right: 4px;
	}
	.step-btn:hover:enabled {
		background-color: gainsboro;
		color: black;
	}
	.step-btn:disabled {
		color: rgba(0, 0, 0, 0.2);
		cursor: default;
	}
	.move-line {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		align-content: flex-start;
		column-gap: 6px;
		padding: 4px 2px;
	}
	/* two rows at the most, as the line folds to once the answer is there */
	.move-line.held-line {
		position: absolute;
		inset: auto 0 0 0;
		visibility: hidden;
		pointer-events: none;
		max-height: 60px;
		overflow: hidden;
	}
	.move-line.unplaced {
		visibility: hidden;
		max-height: 2rem;
		overflow: hidden;
	}
	/* a pair (number + its moves) never breaks across lines */
	.move-pair {
		display: inline-flex;
		align-items: baseline;
		column-gap: 2px;
		white-space: nowrap;
	}
	.move-number {
		font-size: 0.85rem;
	}
	/* the pair's two moves sit close together (the buttons' own padding
	   still separates them and keeps the hover pill intact) */
	.move-pair .move-btn + .move-btn {
		margin-left: -4px;
	}
	.move-btn {
		border: none;
		background-color: transparent;
		border-radius: 3px;
		padding: 1px 4px;
		cursor: pointer;
	}
	/* the "…" at an end of the line that has more: part of the line, there
	   only when there is something behind it */
	.fold-btn {
		flex: none;
		border: none;
		background-color: transparent;
		border-radius: 3px;
		padding: 1px 4px;
		color: rgba(0, 0, 0, 0.5);
		cursor: pointer;
	}
	.fold-close {
		padding: 1px 4px;
		align-self: center;
		display: inline-flex;
	}
	.fold-icon {
		width: 14px;
		height: 14px;
	}
	button.fold-btn:hover {
		background-color: gainsboro;
	}
	.move-measure {
		position: absolute;
		visibility: hidden;
		pointer-events: none;
		height: 0;
		overflow: hidden;
		display: flex;
		flex-wrap: nowrap;
		width: max-content;
	}
	/* a puzzle's moves as the player found them, by colour: green found at
	   once, orange after a miss. On the move the board stands on the colour
	   is kept as it is: the pill itself is the green or the orange, in place
	   of the blue, and the move reads white on it. */
	.move-btn.found {
		color: #1b7a3d;
	}
	.move-btn.found-late {
		color: #c26a00;
	}
	.move-btn.found.current,
	.move-btn.found.current:hover:enabled {
		background-color: #1b7a3d;
		color: white;
	}
	.move-btn.found-late.current,
	.move-btn.found-late.current:hover:enabled {
		background-color: #c26a00;
		color: white;
	}
	/* the library puts a pointer on every input-enabled square; the editor's
	   cursors instead, keyed on the classes the hover and move input set */
	.board :global(.cm-chessboard .board.input-enabled .square) {
		cursor: default;
	}
	.board.pointer-squares :global(.cm-chessboard .board.input-enabled .square) {
		cursor: pointer;
	}
	.board.grab-squares :global(.cm-chessboard .board.input-enabled .square) {
		cursor: grab;
	}
	/* last so an active drag beats the hover cursors */
	.board.grabbing-squares :global(.cm-chessboard .board.input-enabled .square) {
		cursor: grabbing;
	}
	/* the last move's two squares: Lichess's own tint */
	.board :global(.cm-chessboard .markers .marker.marker-last-move) {
		fill: rgb(155, 199, 0);
		opacity: 0.41;
	}
	/* the frame a right move wears: the red frame's shape, in green */
	.board :global(.cm-chessboard .markers .marker.marker-frame-right) {
		stroke: #1b9e4b;
		stroke-width: 1.8px;
		opacity: 0.9;
	}
	/* Lichess's green for the square a piece has been picked up from */
	.board :global(.cm-chessboard .markers .marker.marker-square) {
		fill: rgb(20, 85, 30);
		opacity: 0.5;
	}
	.move-btn:hover:enabled {
		background-color: gainsboro;
	}
	.move-btn:disabled {
		color: rgba(0, 0, 0, 0.35);
		cursor: default;
	}
	.move-btn.current {
		background-color: var(--accent);
		color: white;
	}
	/* where the board opens, for the author writing it: the same bar the
	   board's own editor marks that move with */
	.move-btn.opens-here {
		position: relative;
	}
	/* square-ended and inside the text's height, not the pill's: the button's
	   rounded corners would bend a full-height edge */
	.move-btn.opens-here::before {
		content: "";
		position: absolute;
		left: 0;
		top: 8%;
		bottom: 8%;
		width: 3px;
		background-color: #e0a100;
	}
	/* the front/back boundary in the author view's always-complete line;
	   tucked toward what precedes it, spaced from what it introduces */
	.back-divider {
		align-self: center;
		font-size: 0.875rem;
		color: rgba(0, 0, 0, 0.45);
		margin-left: -2px;
		margin-right: 3px;
	}
	/* mid-pair ("1 e4 Back: d5") the following move hugs closer — a button
	   after the marker misses the pair's own tightening rule */
	.move-pair .move-btn + .back-divider {
		margin-left: 2px;
		margin-right: -2px;
	}
	/* where the boundary can be moved, the marker is the handle */
	.back-divider.draggable {
		position: relative;
		cursor: grab;
		user-select: none;
	}
	/* the handle takes the move line's full height: the text itself is a few
	   pixels tall, and a press that misses it by a hair grabs the board
	   instead and drags that. Absolute, so the line's layout is untouched,
	   and only vertical slack — horizontal would eat into the moves beside
	   it (this element is positioned, so it paints over them) */
	.back-divider.draggable::before {
		content: "";
		position: absolute;
		inset: -7px 0;
	}
	/* at rest past the last move: the line is all front, and the marker is
	   only there to be taken hold of */
	.back-divider.resting {
		color: rgba(0, 0, 0, 0.25);
	}
	.back-divider.draggable:hover,
	.back-divider.dragging {
		color: rgba(0, 0, 0, 0.75);
	}
	.back-divider.dragging {
		cursor: grabbing;
	}
</style>
