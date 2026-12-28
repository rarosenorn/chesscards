<script>
	import { onMount, getContext, tick, untrack } from "svelte"
	import { playMoveSound } from "$lib/sounds.js"
	import TrashIcon from "$lib/icons/Trash.svelte"
	import ScrollArea from "$lib/components/ScrollArea.svelte";
	import GrabHandIcon from "$lib/icons/GrabHand.svelte"
	import "cm-chessboard/assets/chessboard.css"
	import "$lib/board-themes.css"
	import "cm-chessboard/assets/extensions/arrows/arrows.css"
	import "cm-chessboard/assets/extensions/markers/markers.css"
	import "cm-chessboard/assets/extensions/promotion-dialog/promotion-dialog.css"
	import { Chessboard, INPUT_EVENT_TYPE } from "cm-chessboard/src/Chessboard.js"
	import { MOVE_CANCELED_REASON } from "cm-chessboard/src/view/VisualMoveInput.js"
	import { LayeredArrows } from "$lib/layered-arrows.js"
	import { Markers, MARKER_TYPE } from "cm-chessboard/src/extensions/markers/Markers.js"
	import { RightClickAnnotator } from "cm-chessboard/src/extensions/right-click-annotator/RightClickAnnotator.js"
	import { PromotionDialog, PROMOTION_DIALOG_RESULT_TYPE } from "cm-chessboard/src/extensions/promotion-dialog/PromotionDialog.js"
	import { isValidFen } from "$lib/isValidFen.js"
	import { boardFromPgn } from "$lib/pgn.js"
	import { FLIPPED_MOVE_PREFIX, flipTurn, looseChess, applyFreeMove, replayMoves, serializeAnnotations, hasAnnotations, showAnnotations, arrowKey, markerKey, isPositionFinished } from "$lib/board-utils.js"
	import { castleSquare } from "$lib/played-move.js"
	import { DEFAULT_BOARD_PREFS, boardStyleProps, hasBlackBorder, withSpriteCache } from "$lib/board-prefs.js"
	import FlipIcon from "$lib/icons/Flip.svelte"
	import EyeIcon from "$lib/icons/Eye.svelte"
	import EyeOffIcon from "$lib/icons/EyeOff.svelte"
	import Snowflake from "$lib/icons/Snowflake.svelte"

	const boardPrefs = getContext("boardPrefs") ?? (() => DEFAULT_BOARD_PREFS);
	// the palette follows the user's piece set, its sprite inlined so the
	// palette's <use href="#wk"> works in Firefox, which doesn't render <use>
	// that references an external SVG file; only the user's set is loaded
	const spriteLoaders = import.meta.glob("../../../static/chessboard-assets/pieces/*.svg", { query: "?raw", import: "default" });
	const spritePath = set => `../../../static/chessboard-assets/pieces/${set}.svg`;
	let pieceSprite = $state("");
	(spriteLoaders[spritePath(boardPrefs().pieceSet)] ?? spriteLoaders[spritePath(DEFAULT_BOARD_PREFS.pieceSet)])()
		.then(sprite => pieceSprite = sprite);

	// restore: working state captured by persistState when a still-open editor
	// unmounted; takes precedence over the board's data so the editor resumes
	// exactly where it was (invalid FEN mid-typing included)
	// boardOnBack: the board lives on the card's back — the whole board only
	// shows once the card is turned, so a separate back layer makes no sense;
	// the toggle disappears and everything records as the visible layer
	// startInMoves: the position was pasted in from somewhere else, so there is
	// nothing to set up — open on the moves stage
	// frozen/onToggleFrozen: add-cards can freeze a single board so it outlives
	// the card being written; the flake shows the flag on the open editor too.
	// Without the callback (v1's editors, browse) there is nothing to freeze
	// and the button is absent.
	let { board: boardData, restore, persistState, onFenValidityChange, onSave, onCancel, onLiveChange = null, boardOnBack = false, startInMoves = false, frozen = false, onToggleFrozen = null } = $props();

	const emptyPlacement = "8/8/8/8/8/8/8/8"
	const startPlacement = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR"

	// svelte-ignore state_referenced_locally -- deliberately captures the board as it was when the editor opened
	const initial = $state.snapshot(boardData);
	// svelte-ignore state_referenced_locally -- deliberately captures the resume point as of mount
	const resume = restore ? $state.snapshot(restore) : null;

	// start-position FEN, bound to the FEN input (setup mode only); a pending
	// invalid FEN typed in the inline input (fenInput) carries into the editor
	let currentFen = $state(resume?.currentFen ?? (initial.fenInput ?? initial.fen).trim());
	let moves = $state(resume ? [...resume.moves] : [...initial.moves]);
	let annotations = $state(resume ? { ...resume.annotations } : { ...initial.annotations });
	let orientation = $state(resume?.orientation ?? initial.orientation ?? "w");
	// solution layer: moves[solutionFrom..] and solutionAnnotations are the
	// answer, hidden in study until the card is turned
	let solutionFrom = $state(resume ? resume.solutionFrom : (initial.solutionFrom ?? null));
	let solutionAnnotations = $state(resume
		? { ...resume.solutionAnnotations }
		: { ...(initial.solutionAnnotations ?? {}) });
	// the recording toggle: while on, recorded moves and drawn annotations go
	// to the back layer; opens on for boards that already have one
	let recordingAnswer = $state(resume
		? resume.recordingAnswer
		: initial.solutionFrom != null || Object.keys(initial.solutionAnnotations ?? {}).length > 0);
	// the view: front = only what the student sees before turning (back moves
	// hidden, front annotations), back = the turned card (full line, back
	// annotations displacing front's). Independent of the recording toggle
	// (though actually recording into a hidden back opens it). Defaults on —
	// authors see the whole card unless they peek at the student view.
	let showBack = $state(resume ? resume.showBack : true);
	// the position the shown board opens at; null = the start
	let openAt = $state(resume ? resume.openAt : (initial.openAt ?? null));
	// the back moves are to be played in study, not just revealed
	let interactive = $state(resume ? resume.interactive ?? false : (initial.interactive ?? false));

	let fenIsValid = $derived(isValidFen(currentFen));
	// any valid FEN can record moves — free-form setups (two kings, missing
	// kings, extra pieces) included. Where chess.js can hold the position it
	// provides legal moves and SAN; everywhere else moves apply as free-form
	// coordinates (applyFreeMove), which need no chess.js at all.
	const chessJsRepresentable = fen => {
		try {
			return looseChess(fen).fen().split(" ")[0] === fen.trim().split(/\s+/)[0];
		} catch {
			return false;
		}
	}
	let canRecordMoves = $derived(fenIsValid);

	// The strip the finished board carries (Chessboard's .board-header), kept
	// here so opening the editor does not take the number and the side-to-move
	// square away — and does not shift the board up by the strip's height.
	// Whose move it is in the START position, exactly as there: a property of
	// the diagram, not of the position currently on screen.
	let blackToMove = $derived(currentFen.split(" ")[1] === "b");
	let positionFinished = $derived(fenIsValid && isPositionFinished(currentFen));

	// report FEN validity live (and revert to valid on unmount) so callers can
	// show which boards block a save
	$effect(() => {
		onFenValidityChange?.(fenIsValid);
		return () => onFenValidityChange?.(true);
	})

	// svelte-ignore state_referenced_locally -- the open-time value, like initial/resume
	let mode = $state(resume?.mode ?? (initial.moves.length > 0 || (startInMoves && isValidFen(currentFen)) ? "moves" : "setup"));
	// position shown in moves mode; editing continues from the last move
	let currentIndex = $state(resume?.currentIndex ?? initial.moves.length);
	// set by jumpToIndex (a move-list click) for the one position change that
	// follows it: the board snaps there instead of animating the way. A plain
	// let, not $state — the position effect reads and clears it, and a tracked
	// read would put that effect in a loop.
	let snapNextPosition = false;
	let replay = $derived(replayMoves({ fen: currentFen, moves }));
	let positions = $derived(replay.fens);

	// a newly recorded move must be visible: keep the list scrolled to the
	// bottom as it grows (and on open, where editing resumes after the last move)
	let moveListElement = $state();
	$effect(() => {
		void moves.length;
		if (moveListElement) moveListElement.scrollTop = moveListElement.scrollHeight;
	});

	// the board's committed start FEN — always valid, unlike currentFen, which
	// may be invalid mid-typing
	let acceptedFen = resume?.acceptedFen ?? initial.fen.trim();

	// Drops the recorded moves (they no longer apply once the start position
	// changes), keeping only the set position and its annotations (both layers).
	const clearMoves = () => {
		if (moves.length === 0) return;
		moves = [];
		// annotations on later positions are meaningless without the moves
		annotations = annotations[0] ? { 0: annotations[0] } : {};
		solutionAnnotations = solutionAnnotations[0] ? { 0: solutionAnnotations[0] } : {};
		solutionFrom = null;
		openAt = null;
		currentIndex = 0;
	}

	const syncFenFromBoard = () => {
		const rest = currentFen.trim().split(/\s+/).slice(1).join(" ") || "w KQkq - 0 1";
		currentFen = board.getPosition() + " " + rest;
		acceptedFen = currentFen;
	}

	// a pasted FEN is a position from elsewhere: nothing left to set up, so the
	// editor moves on to recording. Typing the same characters must not switch
	// mid-FEN, hence the flag rather than a check inside handleFenInput
	let fenPasted = false;
	// A pasted PGN is read off the clipboard, before the one-line field
	// drops its line breaks and glues moves together
	const handleFenPaste = e => {
		const game = boardFromPgn(e.clipboardData?.getData("text/plain") ?? "");
		if (!game) {
			fenPasted = true;
			return;
		}
		e.preventDefault();
		clearMoves();
		currentFen = game.fen;
		acceptedFen = game.fen;
		moves = game.moves;
		snapNextPosition = true;
		currentIndex = moves.length;
		switchMode("moves");
		tick().then(() => boardElement?.focus({ preventScroll: true }));
	}

	const handleFenInput = () => {
		clearMoves();
		if (isValidFen(currentFen)) {
			acceptedFen = currentFen;
			board.setPosition(currentFen.trim().split(/\s+/)[0], false);
			if (fenPasted) {
				switchMode("moves");
				// a pasted position is ready to record on: hand the board the
				// keyboard, so the wheel steps it without a click first
				tick().then(() => boardElement?.focus({ preventScroll: true }));
			}
		}
		fenPasted = false;
	}

	const setPlacement = placement => {
		clearMoves();
		// setup-stage position changes are always instant
		board.setPosition(placement, false);
		syncFenFromBoard();
	}

	const flipBoard = () => {
		orientation = orientation === "w" ? "b" : "w";
		board.setOrientation(orientation);
	}

	const paletteRows = [
		["wk", "wq", "wr", "wb", "wn", "wp"],
		["bk", "bq", "br", "bb", "bn", "bp"]
	]
	const pieceNames = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };
	const pieceLabel = piece => `${piece[0] === "w" ? "White" : "Black"} ${pieceNames[piece[1]]}`;

	let boardElement;
	let board = $state();
	// piece name like "wq", "trash", or null (null = drag pieces on the board)
	let selectedTool = $state(null);

	// set by validateMoveInput, committed by moveInputFinished
	let pendingSan = null;
	let pendingFen = null;
	// a promotion is committed later, once the dialog picks the piece
	let pendingPromotion = null;

	const commitMove = (san, fen) => {
		playMoveSound(san);
		// recording for the back must show it — otherwise the move would
		// vanish into the hidden layer the moment it lands
		if (recordingAnswerEffective) showBack = true;
		// playing a move mid-list replaces everything after this position
		moves = [...moves.slice(0, currentIndex), san];
		for (const key of Object.keys(annotations)) {
			if (Number(key) > currentIndex) delete annotations[key];
		}
		for (const key of Object.keys(solutionAnnotations)) {
			if (Number(key) > currentIndex) delete solutionAnnotations[key];
		}
		if (recordingAnswerEffective) {
			// the answer starts at the first answer move
			if (solutionFrom == null || solutionFrom > currentIndex) solutionFrom = currentIndex;
		} else {
			// a question move replaces the answer moves that followed it — a
			// changed question invalidates the recorded solution
			solutionFrom = null;
		}
		if (openAt > currentIndex) openAt = currentIndex || null;
		currentIndex += 1;
		// render from chess.js so promotion/castling/en passant show correctly
		board.setPosition(fen, false);
	}

	// set by a castle made by putting the king on its rook, for the length of
	// the event that made it
	let castledOntoRook = false;

	const handleMoveInput = event => {
		// a piece picked up by CLICK (not held): the flags below are reset
		// before the setup handling runs, so capture it here
		// the click that castled landed on the rook: it does not pick it up
		if (event.type === INPUT_EVENT_TYPE.moveInputStarted && castledOntoRook) return castledOntoRook = false;
		const wasClickMove = clickMoving;
		// drag cursor lifecycle: closed hand for the whole drag (any square),
		// back to open hand right at the drop — the hover state is recomputed
		// for the drop square after the position commits, so the cursor is
		// correct before the mouse even moves again
		if (event.type === INPUT_EVENT_TYPE.moveInputStarted) {
			draggingPiece = true;
			clickMoving = false;
			// highlight the picked-up piece's square (also covers click-move,
			// where the selection outlives the press); safe in setup too now
			// that showAnnotations only wipes its own marker types
			board.addMarker(MARKER_TYPE.square, event.squareFrom);
		}
		if (event.type === INPUT_EVENT_TYPE.moveInputFinished || event.type === INPUT_EVENT_TYPE.moveInputCanceled) {
			draggingPiece = false;
			clickMoving = false;
			board.removeMarkers(MARKER_TYPE.square);
			setTimeout(() => {
				hoverPiece = !!(event.squareTo && board.getPiece(event.squareTo));
			}, 0);
		}
		if (mode === "setup") {
			switch (event.type) {
				case INPUT_EVENT_TYPE.moveInputStarted:
					clearMoves();
					return true;
				case INPUT_EVENT_TYPE.validateMoveInput:
					return true;
				case INPUT_EVENT_TYPE.moveInputCanceled:
					// DRAGGING a piece off the board removes it; clicking a
					// piece and then clicking away just cancels — same event,
					// so the gesture decides
					if (event.reason === MOVE_CANCELED_REASON.movedOutOfBoard && event.squareFrom && !wasClickMove) {
						board.setPiece(event.squareFrom, null);
					}
					syncFenFromBoard();
					break;
				case INPUT_EVENT_TYPE.moveInputFinished:
					syncFenFromBoard();
			}
			return;
		}
		// moves mode: legal moves from the shown position, auto-queen promotion.
		// Either side may move: a piece of the side not to move gets the turn
		// flipped first, and the move is stored with the flipped-move prefix so
		// replay repeats the flip.
		// no position to move from while the FEN input holds an invalid FEN
		if (!fenIsValid) return false;
		switch (event.type) {
			case INPUT_EVENT_TYPE.moveInputStarted:
				return true;
			case INPUT_EVENT_TYPE.validateMoveInput: {
				pendingSan = null;
				pendingFen = null;
				pendingPromotion = null;
				const currentPosition = positions[currentIndex];
				if (chessJsRepresentable(currentPosition)) {
					try {
						const chess = looseChess(currentPosition);
						const piece = chess.get(event.squareFrom);
						const flipped = !!piece && piece.color !== chess.turn();
						if (flipped) chess.load(flipTurn(chess.fen()), { skipValidation: true });
						const to = castleSquare(chess, event.squareFrom, event.squareTo);
						const move = chess.move({ from: event.squareFrom, to, promotion: "q" });
						if (to !== event.squareTo) {
							// The king put on its own rook castles. The board is
							// told no — left to make the move itself it would
							// stand the king on the rook's square — and the move
							// is committed from here, once the board has put the
							// king back.
							const san = flipped ? FLIPPED_MOVE_PREFIX + move.san : move.san, fen = chess.fen();
							castledOntoRook = true;
							setTimeout(() => { castledOntoRook = false; }, 0);
							queueMicrotask(() => commitMove(san, fen));
							return false;
						}
						if (move.promotion) {
							pendingPromotion = { from: event.squareFrom, to: event.squareTo, flipped, color: move.color };
						} else {
							pendingSan = flipped ? FLIPPED_MOVE_PREFIX + move.san : move.san;
							pendingFen = chess.fen();
						}
						return true;
					} catch {
						// falls through to the free-form path below
					}
				}
				// positions chess.js can't hold (two same-color kings) and
				// moves it refuses (into check, ...) apply as free-form
				// coordinate moves, stored as "e2-e4"
				const result = applyFreeMove(currentPosition, event.squareFrom, event.squareTo);
				if (!result) return false;
				pendingSan = `${event.squareFrom}-${event.squareTo}`;
				pendingFen = result.fen;
				return true;
			}
			case INPUT_EVENT_TYPE.moveInputFinished:
				if (event.legalMove && pendingPromotion) {
					const { from, to, flipped, color } = pendingPromotion;
					board.showPromotionDialog(to, color, result => {
						if (result?.type === PROMOTION_DIALOG_RESULT_TYPE.pieceSelected) {
							const chess = looseChess(positions[currentIndex]);
							if (flipped) chess.load(flipTurn(chess.fen()), { skipValidation: true });
							const move = chess.move({ from, to, promotion: result.piece.charAt(1) });
							commitMove(flipped ? FLIPPED_MOVE_PREFIX + move.san : move.san, chess.fen());
						} else {
							// canceled: take the visually placed pawn back
							board.setPosition(positions[Math.min(currentIndex, viewLimit)], false);
						}
					});
				} else if (event.legalMove && pendingSan) {
					commitMove(pendingSan, pendingFen);
				}
				pendingSan = null;
				pendingFen = null;
				pendingPromotion = null;
		}
	}

	const handleSquareClick = ({ square, event }) => {
		// left button only — the right button belongs to the annotator
		if (event.button !== 0) return;
		if (!square || !selectedTool || mode !== "setup") return;
		clearMoves();
		board.setPiece(square, selectedTool === "trash" ? null : selectedTool);
		syncFenFromBoard();
	}

	const selectTool = tool => {
		selectedTool = selectedTool === tool ? null : tool;
		// dragging conflicts with click-to-place, so only one is active at a time
		if (selectedTool && board.isMoveInputEnabled()) {
			board.disableMoveInput();
		} else if (!selectedTool && !board.isMoveInputEnabled()) {
			board.enableMoveInput(handleMoveInput);
		}
	}

	let configuredAnimationMs;
	const syncAnimationSpeed = () =>
		// 1ms, not 0: at 0 the animation queue drops the final frame and
		// pieces vanish from the view after a move
		board.props.style.animationDuration = mode === "setup" ? 1 : configuredAnimationMs;

	const switchMode = newMode => {
		if (newMode === mode) return;
		if (newMode === "moves" && !canRecordMoves) return;
		if (selectedTool) selectTool(selectedTool);
		mode = newMode;
		syncAnimationSpeed();
		if (mode === "moves") {
			currentIndex = Math.min(currentIndex, viewLimit);
		} else {
			board.setPosition(currentFen.trim().split(/\s+/)[0], false);
		}
	}

	// the last position reachable in the current view: the front view stops
	// at the back layer's boundary, the back view spans the whole line
	let viewLimit = $derived(
		showBack || solutionFrom == null ? moves.length : Math.min(solutionFrom, moves.length)
	);

	// index of the position annotations are attached to right now
	let annotationIndex = $derived(mode === "setup" ? 0 : Math.min(currentIndex, viewLimit));

	// Cutting the line at a move — the same thing recording a move in its
	// place does to what followed it (commitMove), minus the new move. The
	// move itself goes too, so cutting the first one empties the line.
	const truncateAt = index => {
		moves = moves.slice(0, index);
		for (const key of Object.keys(annotations)) {
			if (Number(key) > index) delete annotations[key];
		}
		for (const key of Object.keys(solutionAnnotations)) {
			if (Number(key) > index) delete solutionAnnotations[key];
		}
		// a back layer starting past the new end has nothing left to hide
		if (solutionFrom != null && solutionFrom >= moves.length) solutionFrom = null;
		if (openAt > index) openAt = index || null;
		// the board lands on the cut, like a click in the list: cutting high
		// up the line can cross a dozen moves, which the animation races through
		snapNextPosition = true;
		currentIndex = index;
	}

	// Beyond the back's start every position is back territory: anything
	// recorded there continues the back line, so the toggle locks on there
	// instead of silently converting the hidden line into visible front moves.
	let answerLocked = $derived(
		solutionFrom != null && mode === "moves" && Math.min(currentIndex, viewLimit) > solutionFrom
	);
	let recordingAnswerEffective = $derived(!boardOnBack && (recordingAnswer || answerLocked));

	// the toggle only routes recordings; the eye opens by itself the moment
	// something is actually recorded into the back (commitMove / capture)
	const setRecording = back => {
		recordingAnswer = back;
	}

	// hiding the back pulls the shown position back inside the front view;
	// the recording toggle is left alone — the eye is only a view
	const setShowBack = on => {
		showBack = on;
		if (!on && solutionFrom != null) currentIndex = Math.min(currentIndex, solutionFrom);
	}

	// for the card editor's T shortcut
	export const toggleAnswer = () => {
		if (!boardOnBack && !answerLocked) setRecording(!recordingAnswer);
	}
	// for its 1 / 2 shortcuts — the two tabs, by their step numbers
	export const showStage = stage => switchMode(stage)
	// The eye governs what the board shows: back view = the turned card (the
	// front's annotations plus the back's, the back's arrows dotted), front
	// view = front only. Erasing a drawn mark takes it out of whichever layer
	// holds it; a fresh one goes to the recording toggle's layer.
	let shownBack = $derived(showBack && !boardOnBack ? solutionAnnotations[annotationIndex] : null);

	// Move-list rows, numbered sequentially (the FEN fullmove counter doesn't
	// advance for flipped/manual moves): a black move joins the preceding row
	// when that row has a white move and no black one yet; otherwise (black
	// moving repeatedly, or a start position with black to move) it gets its
	// own row with an ellipsis in the white column. Each entry keeps its move
	// index so clicking can select the resulting position.
	let moveRows = $derived.by(() => {
		const rows = [];
		let number = 0;
		replay.moveInfos.forEach(({ san, color }, index) => {
			const move = { san, index };
			const last = rows[rows.length - 1];
			// a black move joins the preceding row unless the back begins on
			// it — rows never span the front/back boundary, so the divider
			// can always sit between rows. Such a split row continues its
			// move: it keeps the number ("1 e4 / Back / 1 … d5").
			const continuesLast = color === "b" && last?.white && !last.black;
			if (continuesLast && index !== solutionFrom) {
				last.black = move;
			} else {
				if (!continuesLast) number += 1;
				rows.push({
					number,
					white: color === "w" ? move : null,
					black: color === "b" ? move : null
				});
			}
		});
		return rows;
	});

	// the whole line is always listed; back moves are only clickable while
	// the eye shows the back (the board never displays what the eye hides)
	const moveIsBack = index => solutionFrom != null && index >= solutionFrom;

	// --- dragging the Back divider ---
	// solutionFrom is a gap in the line: the ply the back begins at, or null
	// for a line that is all front — the gap past the last move, where the
	// rule rests. A board that lives on the back has no split to make.
	const splitEditable = $derived(!boardOnBack && moves.length > 0);

	// The boundary moves a ply at a time, from two chevrons on the rule
	// itself: up takes the move above it into the back, down hands the move
	// below back to the front, and past the last move nothing is back at all
	// (solutionFrom null), which is where the rule rests.
	const boundaryGap = $derived(solutionFrom ?? moves.length);
	const nudgeBoundary = step => {
		const next = Math.min(moves.length, Math.max(0, boundaryGap + step));
		solutionFrom = next >= moves.length ? null : next;
	}

	// the annotator draws on right-click; capture its state after the event settles.
	// getArrows/getMarkers instead of getAnnotations: cm-chessboard 8.12.12 binds
	// getAnnotations to the wrong object, making it throw
	const captureAnnotations = () => setTimeout(() => {
		if (!board?.getArrows || !board?.getMarkers) return;
		const drawn = serializeAnnotations({
			arrows: board.getArrows(),
			markers: board.getMarkers()
		});
		const drawnArrows = new Set(drawn.arrows.map(arrowKey));
		const drawnMarkers = new Set(drawn.markers.map(markerKey));
		const front = annotations[annotationIndex];
		const back = shownBack;
		const kept = layer => layer && {
			arrows: (layer.arrows ?? []).filter(arrow => drawnArrows.has(arrowKey(arrow))),
			markers: (layer.markers ?? []).filter(marker => drawnMarkers.has(markerKey(marker)))
		};
		const shownArrows = new Set([...(front?.arrows ?? []), ...(back?.arrows ?? [])].map(arrowKey));
		const shownMarkers = new Set([...(front?.markers ?? []), ...(back?.markers ?? [])].map(markerKey));
		const added = {
			arrows: drawn.arrows.filter(arrow => !shownArrows.has(arrowKey(arrow))),
			markers: drawn.markers.filter(marker => !shownMarkers.has(markerKey(marker)))
		};
		let nextFront = kept(front);
		let nextBack = back ? kept(back) : solutionAnnotations[annotationIndex];
		const toBack = recordingAnswerEffective;
		const grown = layer => ({
			arrows: [...(layer?.arrows ?? []), ...added.arrows],
			markers: [...(layer?.markers ?? []), ...added.markers]
		});
		if (toBack) nextBack = grown(nextBack);
		else nextFront = grown(nextFront);
		const write = (target, value) => {
			if (hasAnnotations(value)) target[annotationIndex] = value;
			else delete target[annotationIndex];
		}
		write(annotations, nextFront);
		if (!boardOnBack) write(solutionAnnotations, nextBack);
		// recording for the back must show it — otherwise the drawing
		// would vanish into the hidden layer the moment it is captured
		if (toBack && hasAnnotations(added)) showBack = true;
	})

	// keep the board and drawn annotations in sync with the viewed position
	// (and the view: front/back switches which layer is shown)
	$effect(() => {
		if (!board) return;
		// mid-typing an invalid FEN there is no position to show — the board
		// keeps the last accepted one, as it does in setup
		if (mode === "moves" && fenIsValid) {
			board.setPosition(positions[Math.min(currentIndex, viewLimit)], !snapNextPosition);
		}
		snapNextPosition = false;
		showAnnotations(board, annotations[annotationIndex], shownBack);
	})

	// Pressing the board must move pieces, never start an item drag: the
	// dnd library's drag listener sits on the surrounding card item, so keep
	// board presses from bubbling to it. Plain stopPropagation (bubble phase,
	// on the board itself) leaves cm-chessboard's own listeners unaffected.
	// preventDefault keeps focus where it is (the add-cards document), the
	// same way the menu bar's buttons do — cm-chessboard's input runs on
	// pointer events and doesn't need the mouse default.
	const stopDndPress = e => {
		e.stopPropagation();
		e.preventDefault();
	}

	// pointer only over squares holding a piece (or always, while a palette
	// tool is selected): the library's blanket input-enabled pointer is
	// overridden in CSS, keyed on the pointer-squares class below.
	// With a tool selected, a translucent ghost of it follows the cursor
	// (lichess-style), so you see what you're about to place.
	let hoverPiece = $state(false);
	let draggingPiece = $state(false);
	// the drag ghost rides the pointer over whatever happens to be beneath it
	// (palette gaps, board margins), so the closed hand comes from a
	// page-wide override for the drag's duration
	$effect(() => {
		document.body.classList.toggle("piece-grabbing", draggingPiece);
		return () => document.body.classList.remove("piece-grabbing");
	});
	// a piece was click-selected (pressed and released in place) and awaits a
	// destination click — pointer, not the drag cursors, until then
	let clickMoving = $state(false);

	// pointerup (the library's finish/cancel path) always precedes mouseup, so
	// if the press ends with move input still live, it was a click-select
	const handleBoardMouseUp = () => {
		if (draggingPiece) {
			draggingPiece = false;
			clickMoving = true;
		}
	}
	let ghostPos = $state(null);
	const handleBoardHoverCursor = e => {
		const square = e.target.closest?.("[data-square]")?.getAttribute("data-square");
		hoverPiece = !!(square && board.getPiece(square));
		if (selectedTool) {
			const rect = boardElement.getBoundingClientRect();
			ghostPos = { x: e.clientX - rect.left, y: e.clientY - rect.top };
		} else {
			ghostPos = null;
		}
	}
	const clearHoverCursor = () => {
		hoverPiece = false;
		ghostPos = null;
	}

	onMount(() => {
		board = withSpriteCache(boardPrefs().pieceSet, () => new Chessboard(boardElement, {
			// acceptedFen, not currentFen: a restored FEN may be invalid
			// mid-typing; the board shows the last accepted position
			position: acceptedFen,
			orientation,
			assetsUrl: "/chessboard-assets/",
			style: boardStyleProps(boardPrefs()),
			// autoMarkers off: no corner frames on origin/destination; the
			// picked-up piece's square gets a background marker instead (below)
			extensions: [{ class: LayeredArrows }, { class: Markers, props: { autoMarkers: null } }, { class: RightClickAnnotator }, { class: PromotionDialog }]
		}))
		// in the setup stage every piece movement is instant; recorded-move
		// playback in the moves stage keeps the configured animation
		configuredAnimationMs = board.props.style.animationDuration;
		syncAnimationSpeed();
		board.enableMoveInput(handleMoveInput);
		board.enableSquareSelect("pointerdown", handleSquareClick);
		boardElement.addEventListener("mousedown", stopDndPress);
		boardElement.addEventListener("touchstart", stopDndPress);
		boardElement.addEventListener("mouseup", captureAnnotations);
		boardElement.addEventListener("mouseup", handleBoardMouseUp);
		boardElement.addEventListener("mousemove", handleBoardHoverCursor);
		boardElement.addEventListener("mouseleave", clearHoverCursor);
		boardElement.addEventListener("wheel", handleWheel, { passive: false });
		// the FEN row matches the board's whole-pixel rendered width (border
		// included) instead of overhanging it; offsetWidth + outer observation
		// for the same transform/replacement reasons as Chessboard.svelte
		const syncWidth = () => boardElement.closest(".board-column").style.setProperty(
			"--board-px", boardElement.firstElementChild.offsetWidth + "px"
		);
		syncWidth();
		const resizeObserver = new ResizeObserver(syncWidth);
		resizeObserver.observe(boardElement.firstElementChild);
		resizeObserver.observe(boardElement);
		return () => {
			resizeObserver.disconnect();
			boardElement.removeEventListener("mousedown", stopDndPress);
			boardElement.removeEventListener("touchstart", stopDndPress);
			boardElement.removeEventListener("mouseup", captureAnnotations);
			boardElement.removeEventListener("mouseup", handleBoardMouseUp);
			boardElement.removeEventListener("mousemove", handleBoardHoverCursor);
			boardElement.removeEventListener("mouseleave", clearHoverCursor);
			boardElement.removeEventListener("wheel", handleWheel);
			board.destroy();
			// hand the working state to the parent; it only keeps it if the
			// editor is still open (not unmounting because of Ok/Cancel)
			persistState?.({
				currentFen,
				moves: $state.snapshot(moves),
				annotations: $state.snapshot(annotations),
				solutionFrom,
				solutionAnnotations: $state.snapshot(solutionAnnotations),
				openAt,
				interactive,
				recordingAnswer,
				showBack,
				orientation,
				mode,
				currentIndex,
				acceptedFen
			});
		}
	})

	// The applied board data; parents use this to auto-apply open editors on
	// submit. An invalid FEN is never committed as the board's fen — it rides
	// along as fenInput (pending text) for the card validators to catch.
	export const getBoardData = () => ({
		fen: isValidFen(currentFen) ? currentFen : acceptedFen,
		fenInput: isValidFen(currentFen) ? undefined : currentFen,
		moves: $state.snapshot(moves),
		annotations: $state.snapshot(annotations),
		solutionFrom,
		solutionAnnotations: $state.snapshot(solutionAnnotations),
		openAt,
		interactive,
		orientation
	});

	// the working state, reported to the host as it changes, so the document
	// stays live while the editor is open (Cancel restores from the host's own
	// snapshot). The mount-time run reports nothing: that state is the host's.
	// The callback is called untracked — the host recreates it on the very
	// re-render each report causes, and tracking it would loop the effect.
	let liveReported = false;
	$effect(() => {
		const data = getBoardData();
		if (!liveReported) {
			liveReported = true;
			return;
		}
		untrack(() => onLiveChange?.(data));
	})

	export const save = () => onSave(getBoardData())

	// stepping forward sounds the move being made, stepping back the move
	// being unmade (both are the move crossed between the two positions)
	const goToIndex = index => {
		const from = Math.min(currentIndex, viewLimit);
		if (index !== from) {
			const crossed = index > from ? index - 1 : from - 1;
			playMoveSound(replay.moveInfos[crossed]?.san);
		}
		currentIndex = index;
	}

	// A click in the move list jumps to that position rather than playing the
	// way there: no sound, and the board snaps instead of animating (a click
	// can cross a dozen moves, which the animation would race through).
	let shownIndex = $derived(Math.min(currentIndex, viewLimit));
	let opensHere = $derived((openAt ?? 0) === shownIndex);
	const toggleOpenAt = () => {
		openAt = opensHere ? null : shownIndex || null;
	}

	const jumpToIndex = index => {
		snapNextPosition = true;
		currentIndex = index;
	}

	// No arrow stepping in here: the editor is open inside a card being
	// written (add-cards keeps the document focused with its caret parked
	// beside the board), and the arrows belong to that text and that caret
	// throughout. The wheel over the board and a click in the move list are
	// the ways through the recording.

	// scroll steps through the moves like on the card boards (lichess-style);
	// deltas accumulate so trackpads don't fire a step per micro-tick, and
	// page scroll is swallowed over the board while it has moves to step.
	// Attached manually: svelte's wheel handlers are passive, which forbids
	// preventDefault.
	let wheelAcc = 0;
	let lastWheel = 0;
	const handleWheel = e => {
		if (mode !== "moves" || viewLimit === 0) return;
		e.preventDefault();
		const now = performance.now();
		if (now - lastWheel > 250) wheelAcc = 0;
		lastWheel = now;
		wheelAcc += e.deltaY;
		if (wheelAcc > 40) {
			goToIndex(Math.min(currentIndex + 1, viewLimit));
			wheelAcc = 0;
		} else if (wheelAcc < -40) {
			goToIndex(Math.max(Math.min(currentIndex, viewLimit) - 1, 0));
			wheelAcc = 0;
		}
	}
</script>

<!-- a move in the list: the move itself, and a cross that cuts the line
     here — hidden until the pointer is on the move -->
{#snippet moveCell(move)}
	{@const hidden = !showBack && moveIsBack(move.index)}
	<span class="move-cell">
		<button
			class="move-btn"
			class:current={Math.min(currentIndex, viewLimit) === move.index + 1}
			class:opens-here={openAt === move.index + 1}
			disabled={hidden}
			onclick={() => jumpToIndex(move.index + 1)}
		>
			{move.san}
		</button>
		{#if !hidden}
			<button
				class="move-cut"
				aria-label="Delete this move and the moves after it"
				onclick={() => truncateAt(move.index)}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path d="M4 4 20 20 M20 4 4 20" />
				</svg>
			</button>
		{/if}
	</span>
{/snippet}

{#snippet backDivider(resting)}
	<div class="back-divider" class:resting={resting}>
		{#if splitEditable}
			<button
				class="nudge-btn"
				aria-label="Back starts one move earlier"
				disabled={boundaryGap === 0}
				onclick={() => nudgeBoundary(-1)}
			>&#9650;</button>
		{/if}
		<span>Back</span>
		{#if splitEditable}
			<button
				class="nudge-btn"
				aria-label="Back starts one move later"
				disabled={boundaryGap === moves.length}
				onclick={() => nudgeBoundary(1)}
			>&#9660;</button>
		{/if}
	</div>
{/snippet}

<!-- hidden sprite the palette's <use href="#..."> references (see import) -->
<div class="sprite-host" aria-hidden="true">{@html pieceSprite}</div>

<div class="editor">
	<div class="board-column">
		<!-- the same strip the closed board shows, in the same place: its
		     number (drawn by the page's board counter onto .board-header) and
		     the side to move -->
		<div class="board-header">
			{#if !positionFinished}
				<span
					class="side-to-move"
					class:black={blackToMove}
					role="img"
					aria-label={blackToMove ? "Black to move" : "White to move"}
				></span>
			{/if}
			<!-- the board's Interactive mark, here with the switch that sets it: on,
			     the back moves are played in study rather than revealed -->
			<label class="interactive-switch">
				Interactive
				<button
					class="switch"
					role="switch"
					aria-checked={interactive}
					aria-label="Interactive"
					onclick={() => interactive = !interactive}
				></button>
			</label>
		</div>
		<div class="ghost-host">
			<!-- focusable (tabindex -1) so a freshly opened editor can receive
			     focus on the board itself without scrolling to the FEN input -->
			<div
				class="board"
				class:black-border={hasBlackBorder(boardPrefs())}
				class:tool-squares={selectedTool !== null}
				class:pointer-squares={clickMoving}
				class:grab-squares={hoverPiece && selectedTool === null && !clickMoving}
				class:grabbing-squares={draggingPiece}
				tabindex="-1"
				bind:this={boardElement}
			></div>
			{#if ghostPos && selectedTool}
				<div
					class="tool-ghost"
					class:trash-ghost={selectedTool === "trash"}
					style:left={ghostPos.x + "px"}
					style:top={ghostPos.y + "px"}
				>
					{#if selectedTool === "trash"}
						<span class="ghost-tool"><TrashIcon /></span>
					{:else}
						<svg class="ghost-tool" viewBox="0 0 40 40"><use href="#{selectedTool}" /></svg>
					{/if}
				</div>
			{/if}
		</div>
		<div class="fen-row">
			<input
				class="fen-input"
				class:invalid={!fenIsValid}
				bind:value={currentFen}
				oninput={handleFenInput}
				onpaste={handleFenPaste}
			/>
			<button class="std-btn flip-btn" onclick={flipBoard}><FlipIcon /></button>
			{#if !boardOnBack}
				<button
					class="std-btn show-back-btn"
					aria-pressed={showBack}
					onclick={() => setShowBack(!showBack)}
				>
					{#if showBack}<EyeIcon />{:else}<EyeOffIcon />{/if}
					<span>Back</span>
				</button>
			{/if}
			{#if onToggleFrozen}
				<button
					class="std-btn freeze-btn"
					class:frozen
					aria-pressed={frozen}
					aria-label={frozen ? "Unfreeze this board: it will clear with its side" : "Freeze this board: it will stay for the next card"}
					onclick={onToggleFrozen}
				>
					<Snowflake />
				</button>
			{/if}
		</div>
	</div>
	<div class="side-panel">
		<!-- Above the stages: which side recorded moves and drawn annotations
		     belong to; it governs both editor stages. A board on the card's
		     back is hidden as a whole, so it has no separate back layer and
		     the control disappears. -->
		{#if !boardOnBack}
		<div class="layer-row">
			<span
				class="layer-label"
				id="layer-label"
				title="Moves and annotations for back will appear when card is turned"
			>
				Moves and annotations for
			</span>
			<div class="layer-segments" role="radiogroup" aria-labelledby="layer-label" title="Shortcut key: t">
				<button
					role="radio"
					aria-checked={!recordingAnswerEffective}
					class:selected={!recordingAnswerEffective}
					disabled={answerLocked}
					onclick={() => setRecording(false)}
				>
					Front
				</button>
				<button
					role="radio"
					aria-checked={recordingAnswerEffective}
					class:selected={recordingAnswerEffective}
					onclick={() => setRecording(true)}
				>
					Back
				</button>
			</div>
		</div>
		{/if}
		<!-- the two stages as peer modes: set up a position, record moves on it -->
		<div class="stage-segments" role="tablist" aria-label="Editor stage">
			<button
				role="tab"
				aria-selected={mode === "setup"}
				class:selected={mode === "setup"}
				onclick={() => switchMode("setup")}
			>
				Set position
			</button>
			<button
				role="tab"
				aria-selected={mode === "moves"}
				class:selected={mode === "moves"}
				disabled={!canRecordMoves}
				title={canRecordMoves ? "" : "Enter a valid FEN to record moves"}
				onclick={() => switchMode("moves")}
			>
				Moves
			</button>
		</div>
		{#if mode === "setup"}
			<div class="palette">
				{#each paletteRows as row}
					<div class="palette-row">
						{#each row as piece}
							<button
								class="palette-piece"
								class:selected={selectedTool === piece}
								aria-label={pieceLabel(piece)}
								onclick={() => selectTool(piece)}
							>
								<svg viewBox="0 0 40 40">
									<use href="#{piece}" />
								</svg>
							</button>
						{/each}
					</div>
				{/each}
				<div class="tool-row">
					<button
						class="palette-piece trash"
						class:selected={selectedTool === "trash"}
						onclick={() => selectTool("trash")}
					>
						<TrashIcon />
					</button>
					<button
						class="palette-piece"
						class:selected={selectedTool === null}
						onclick={() => selectTool(null)}
					>
						<GrabHandIcon />
					</button>
				</div>
			</div>
			<div class="position-buttons">
				<button class="std-btn" onclick={() => setPlacement(startPlacement)}>Start position</button>
				<button class="std-btn" onclick={() => setPlacement(emptyPlacement)}>Clear board</button>
			</div>
		{:else}
			<div class="move-list">
				<ScrollArea bind:element={moveListElement} style="display: flex; flex-direction: column">
				{#each moveRows as row}
					{#if solutionFrom != null && (row.white?.index ?? row.black?.index) === solutionFrom}
						{@render backDivider(false)}
					{/if}
					<div class="move-row">
						<span class="move-number">{row.number}</span>
						{#if row.white}
							{@render moveCell(row.white)}
						{:else}
							<span class="move-btn ellipsis">...</span>
						{/if}
						{#if row.black}
							{@render moveCell(row.black)}
						{/if}
					</div>
				{/each}
				<!-- the resting spot: a line that is all front -->
				{#if splitEditable && solutionFrom == null}
					{@render backDivider(true)}
				{/if}
				</ScrollArea>
			</div>
			<!-- stepping through the recording, for the pointer: the arrow keys
			     belong to the card's text while an editor is open -->
			<div class="step-row">
				<button
					class="std-btn open-here-btn"
					aria-pressed={opensHere}
					onclick={toggleOpenAt}
				>Open here</button>
				<button
					class="std-btn step-btn"
					aria-label="Previous move"
					disabled={Math.min(currentIndex, viewLimit) === 0}
					onclick={() => goToIndex(Math.max(Math.min(currentIndex, viewLimit) - 1, 0))}
				>&#9664;</button>
				<button
					class="std-btn step-btn"
					aria-label="Next move"
					disabled={Math.min(currentIndex, viewLimit) === viewLimit}
					onclick={() => goToIndex(Math.min(currentIndex + 1, viewLimit))}
				>&#9654;</button>
			</div>
		{/if}
		<div class="actions">
			<button class="std-btn" onclick={onCancel}>Cancel</button>
			<button class="std-btn" onclick={save}>Save</button>
		</div>
	</div>
</div>

<style>
	/* hidden, but not display: none, which would stop the Merida pieces'
	   shading rendering */
	.sprite-host {
		position: absolute;
		width: 0;
		height: 0;
		overflow: hidden;
	}
	/* the dialog auto-focuses its first option (queen) and strokes it, which
	   looks like a divider between queen and rook; hover still highlights */
	:global(svg.cm-chessboard .promotion-dialog-group .promotion-dialog-button-group:focus .promotion-dialog-button) {
		stroke: none;
	}
	.editor {
		/* what "picked, and waiting to be placed" looks like — worn by the
		   palette's chosen piece and by the square a piece is lifted from,
		   which are the same act */
		--tool-selected: #ffff33;
		position: relative;
		width: 100%;
	}
	.board-column {
		/* reserves the side panel's 300px + 20px gutter */
		margin-right: 320px;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	/* Chessboard's strip, repeated here so a board keeps its number and its
	   side-to-move square while it is being edited — same metrics, so the
	   board does not move when the editor opens or closes. The number itself
	   is drawn by the page's counter rule onto ::before (CardSideBlockEditor),
	   which is why the strip is always rendered even when it is empty. */
	.board-header {
		display: flex;
		align-items: center;
		gap: 7px;
		min-height: 1.26rem;
		margin-bottom: 2px;
		padding-left: 6px;
		box-sizing: border-box;
	}
	.side-to-move {
		/* whole pixels, not rem: at a fractional size the border rasterizes
		   thicker on two sides and the square reads as a rectangle */
		width: 14px;
		height: 14px;
		background: white;
		border: 1px solid #262626;
		box-sizing: border-box;
		align-self: baseline;
		margin-top: 4px;
	}
	.side-to-move.black {
		background: #262626;
	}
	.board {
		border-radius: 2px 2px 0 0;
	}
	/* programmatic focus target only (tabindex -1); no visible ring */
	.board:focus {
		outline: none;
	}
	/* The picked-up piece's square wears the palette's selected yellow, not
	   the default faint black: picking a piece up off the board and picking
	   one out of the palette are the same act, so they read the same. */
	/* fully opaque: a translucent fill blends differently with light and
	   dark squares, making the highlight look inconsistent */
	.board :global(.cm-chessboard .markers .marker.marker-square) {
		fill: var(--tool-selected);
		opacity: 1;
	}
	/* the library puts a pointer on every input-enabled square; instead:
	   pointer while a palette tool is selected (clicking any square acts),
	   grab over draggable pieces, default otherwise */
	.board :global(.cm-chessboard .board.input-enabled .square) {
		cursor: default;
	}
	/* with a tool selected the native cursor disappears over the board: the
	   ghost's own arrow replaces it (lichess-style). Every element too —
	   squares and pieces carry their own cursor rules, which would sit on
	   top of the ghost (an element's cursor beats an inherited none) */
	.board.tool-squares :global(.cm-chessboard),
	.board.tool-squares :global(.cm-chessboard *) {
		cursor: none;
	}
	/* during a click-move the next click acts, so the whole board shows a
	   pointer; the input-enabled variant matches the default-cursor rule's
	   specificity, which would otherwise win while move input is live */
	.board.pointer-squares :global(.cm-chessboard .square),
	.board.pointer-squares :global(.cm-chessboard .board.input-enabled .square) {
		cursor: pointer;
	}
	/* preview of the selected tool riding the cursor: an arrow whose tip sits
	   at the actual pointer position, with the translucent tool below-right;
	   never intercepts the clicks that place/remove pieces */
	.ghost-host {
		position: relative;
	}
	.tool-ghost {
		position: absolute;
		pointer-events: none;
		z-index: 3;
		width: calc(var(--board-px, 400px) / 8 * 0.8);
		height: calc(var(--board-px, 400px) / 8 * 0.8);
		/* the pointer position is the ghost's center */
		transform: translate(-50%, -50%);
	}
	.tool-ghost .ghost-tool {
		position: absolute;
		left: 0;
		top: 0;
		width: 100%;
		height: 100%;
		max-width: none;
		opacity: 0.65;
	}
	.tool-ghost svg.ghost-tool {
		display: block;
	}
	.tool-ghost.trash-ghost .ghost-tool {
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 1.4rem;
		color: #333;
	}
	.board.grab-squares :global(.cm-chessboard .board.input-enabled .square) {
		cursor: grab;
	}
	/* last so an active drag beats the hover/tool cursors */
	.board.grabbing-squares :global(.cm-chessboard .board.input-enabled .square) {
		cursor: grabbing;
	}
	/* border on the whole-pixel inner box so the frame hugs the board; the
	   dark background makes rasterization slack at fractional zoom read as
	   border, not white. The FEN bar overlaps 2px, so the bottom border is
	   widened to keep 2px visible. See Chessboard.svelte. */
	.board.black-border > :global(div) {
		border: 2px solid #404040;
		background-color: #404040;
		border-radius: 2px 2px 0 0;
		border-bottom-width: 4px;
	}
	.board > :global(div) {
		margin: 0 auto;
	}
	.fen-row {
		display: flex;
		/* matches the board's rendered width; the -1px covers the
		   sub-device-pixel seam Chromium can open at fractional zoom */
		width: var(--board-px, 100%);
		box-sizing: border-box;
		margin: -1px auto 0 auto;
		position: relative;
	}
	.board-column:has(.board.black-border) .fen-row {
		margin-top: -2px;
	}
	/* the flake keeps the flip button's square footprint. Off it is a near
	   black, reading as the icons it sits beside (greyscale + a low
	   brightness, which darkens the flake without flattening its shape); on
	   it is simply itself */
	.freeze-btn :global(svg) {
		filter: grayscale(1) brightness(0.3);
		transition: filter 110ms ease;
	}
	.freeze-btn.frozen :global(svg) {
		filter: none;
	}
	.fen-input {
		flex-grow: 1;
		min-width: 0;
		border: 1px solid lightgrey;
		border-bottom: 1px solid darkgrey;
		background-color: #f5f5f5;
		border-radius: 0;
		padding: 3px 6px;
	}
	/* the buttons overlap the input by 1px (the shared-border trick) and
	   paint after it, so a focused input must rise above them or its ring
	   is clipped on the right */
	.fen-input:focus,
	.fen-input:focus-visible {
		position: relative;
		z-index: 1;
	}
	/* joins the FEN bar seamlessly: shared border via the -1px overlap */
	.flip-btn,
	.freeze-btn,
	.show-back-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 0;
		margin-left: -1px;
	}
	.flip-btn {
		padding: 3px 30px;
	}
	.freeze-btn {
		width: 36px;
		padding: 3px 0;
		font-size: 1.05rem;
		line-height: 0;
	}
	/* fixed width so the eye toggling open/closed never shifts the bar;
	   font matches the saved boards' bar buttons (their default size) */
	.show-back-btn {
		width: 84px;
		padding: 3px 0;
		gap: 5px;
		white-space: nowrap;
	}
	.fen-input.invalid {
		border: 1px solid #c00;
		outline-color: #c00;
	}
	/* numbered wizard steps on a full-width track: the circled numbers carry
	   the order, the active step lifts white with a dark-filled number */
	.stage-segments {
		display: flex;
		background-color: #e6e6e6;
		border-radius: 6px;
		padding: 2px;
	}
	.stage-segments button {
		flex: 1 1 0;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		padding: 3px 4px;
		border: none;
		border-radius: 4px;
		background-color: transparent;
		color: rgba(0, 0, 0, 0.5);
		font-size: 0.9rem;
		cursor: pointer;
	}
	.stage-segments button:hover:enabled:not(.selected) {
		color: black;
		background-color: rgba(0, 0, 0, 0.05);
	}
	/* the std-btn key press, borrowed for the segments: the tab dips 1px,
	   instantly (no transition), and a selected one's depth flattens away */
	.stage-segments button:active:enabled {
		transform: translateY(1px);
	}
	.stage-segments button.selected:active:enabled {
		box-shadow: none;
	}
	.stage-segments button.selected {
		background-color: white;
		box-shadow: rgba(0, 0, 0, 0.18) 0 1px 2px;
		color: black;
		font-weight: 500;
	}
	.stage-segments button:disabled {
		color: rgba(0, 0, 0, 0.3);
		cursor: default;
	}
	/* which side receives recordings: label and Front|Back segments on one
	   line, together spanning the same width as the stage tabs below */
	/* sits a touch closer to the tabs than the panel's default gap */
	.layer-row {
		display: flex;
		align-items: center;
		gap: 4px;
		margin-bottom: -4px;
	}
	/* bare text next to a boxed control reads left-shifted; the small indent
	   optically aligns the label with the tabs' left edge. The dashed
	   underline is the has-a-tooltip convention. */
	.layer-label {
		padding-left: 2px;
		font-size: 0.85rem;
		color: rgba(0, 0, 0, 0.6);
		white-space: nowrap;
		text-decoration: underline dashed rgba(0, 0, 0, 0.35);
		text-underline-offset: 3px;
		cursor: help;
	}
	.layer-segments {
		flex: 1 1 0;
		display: flex;
		gap: 2px;
		background-color: #e6e6e6;
		border-radius: 999px;
		padding: 2px;
	}
	.layer-segments button {
		flex: 1 1 0;
		padding: 2px 0;
		border: none;
		border-radius: 999px;
		background-color: transparent;
		color: rgba(0, 0, 0, 0.55);
		font-size: 0.85rem;
		cursor: pointer;
	}
	.layer-segments button:hover:enabled:not(.selected) {
		color: black;
		background-color: rgba(0, 0, 0, 0.05);
	}
	/* same press as the stage tabs above */
	.layer-segments button:active:enabled {
		transform: translateY(1px);
	}
	.layer-segments button.selected:active:enabled {
		box-shadow: none;
	}
	.layer-segments button.selected {
		background-color: white;
		box-shadow: rgba(0, 0, 0, 0.18) 0 1px 2px;
		color: black;
	}
	.layer-segments button:disabled {
		color: rgba(0, 0, 0, 0.3);
		cursor: default;
	}
	/* pinned to the board column's height, so a long move list scrolls inside
	   the panel (.move-list) instead of growing the editor */
	/* inset from the editor edge so the panel column sits centered between
	   the board and the editor's right edge (10px gutter on both sides) */
	.side-panel {
		--action-btn-width: 84px;
		position: absolute;
		/* below .board-header's strip (1.26rem + its 2px margin), so the panel
		   spans the board itself and not the number / side-to-move row above it */
		top: calc(1.26rem + 2px);
		right: 5px;
		bottom: 0;
		width: 300px;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	/* lichess-style palette: borderless tiles, flush grid */
	.palette {
		display: flex;
		flex-direction: column;
	}
	.tool-row {
		display: flex;
	}
	/* bin/hand tiles match the piece tiles' size (a sixth of the row) */
	.tool-row > .palette-piece {
		flex: 0 0 calc(100% / 6);
		width: auto;
		height: auto;
		aspect-ratio: 1;
	}
	.palette-row {
		display: flex;
	}
	.palette-row > .palette-piece {
		flex: 1 1 0;
		width: auto;
		height: auto;
		aspect-ratio: 1;
	}
	.palette-piece {
		width: 44px;
		height: 44px;
		display: flex;
		justify-content: center;
		align-items: center;
		background-color: white;
		border: none;
		cursor: pointer;
		font-size: 1.3rem;
		padding: 2px;
	}
	.palette-piece:hover {
		background-color: gainsboro;
	}
	/* the bin and hand tools render larger than the 1.3rem default; the
	   pieces size themselves via their own svg rule below */
	.palette-piece.trash,
	.tool-row .palette-piece {
		font-size: 1.7rem;
		color: #333;
	}
	/* selection reads through the background alone */
	.palette-piece.selected {
		background-color: var(--tool-selected);
	}
	.palette-piece svg {
		width: 100%;
		height: 100%;
	}
	/* fills the panel's remaining height, pushing the buttons to the bottom */
	.move-list {
		display: flex;
		flex-direction: column;
		/* sized by its moves, shrinking (and scrolling) only once they outrun
		   the panel: the step row below rides just under the last move until
		   the list fills, and from then on sits at the panel's bottom */
		flex: 0 1 auto;
		min-height: 0;
	}
	/* lichess-style rows: number gutter + two equal move columns filling the panel */
	.move-row {
		display: grid;
		grid-template-columns: 2.2em minmax(0, 1fr) minmax(0, 1fr);
		align-items: stretch;
	}
	.move-number {
		font-size: 0.85rem;
		color: rgba(0, 0, 0, 0.6);
		background-color: rgba(0, 0, 0, 0.04);
		padding: 3px 0 3px 6px;
	}
	/* the move fills its column; the cross rides on top of its right end,
	   so showing it never shifts the move text or the column widths */
	.move-cell {
		position: relative;
		display: flex;
		min-width: 0;
	}
	.move-cell > .move-btn {
		flex: 1;
		min-width: 0;
	}
	/* the cross owns the right end of the move: a patch that fills the move's
	   height, a little narrower than tall, flush to its right edge */
	.move-cut {
		position: absolute;
		top: 0;
		bottom: 0;
		right: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		aspect-ratio: 0.9;
		padding: 0;
		border: none;
		background-color: transparent;
		color: rgba(0, 0, 0, 0.55);
		cursor: pointer;
	}
	/* hovering the cross itself lightens its patch, on grey and on blue alike */
	.move-cut:hover {
		background-color: rgba(255, 255, 255, 0.4);
	}
	/* bare cross, no chip — it takes the colour of the row it sits on, so it
	   also reads on the current move, which is filled with the accent colour */
	.move-cut svg {
		width: 14px;
		height: 14px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2.1;
	}
	.move-cell:has(.move-btn.current) .move-cut {
		color: rgba(255, 255, 255, 0.85);
	}
	/* without a pointer there is no hover to reveal it, so it stays out */
	@media (hover: hover) {
		.move-cut {
			opacity: 0;
		}
	}
	.move-cell:hover .move-cut,
	.move-cut:focus-visible {
		opacity: 1;
	}
	.move-btn {
		border: none;
		background-color: transparent;
		padding: 3px 8px;
		text-align: left;
		cursor: pointer;
	}
	.move-btn.ellipsis {
		cursor: default;
		color: rgba(0, 0, 0, 0.5);
	}
	.move-cell:hover > button.move-btn:enabled {
		background-color: gainsboro;
	}
	button.move-btn:disabled {
		color: rgba(0, 0, 0, 0.35);
		cursor: default;
	}
	/* the front/back boundary in the always-complete move list */
	.back-divider {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 2px 0;
	}
	.back-divider::before,
	.back-divider::after {
		content: "";
		flex: 1;
		border-top: 1px solid rgba(0, 0, 0, 0.25);
	}
	.back-divider span {
		font-size: 0.8rem;
		color: rgba(0, 0, 0, 0.45);
	}
	/* the chevrons that walk the boundary: the rule's own controls, so they
	   read as part of it rather than as buttons sitting on the list */
	.nudge-btn {
		border: none;
		background: none;
		padding: 0 2px;
		font-size: 0.6rem;
		line-height: 1;
		color: rgba(0, 0, 0, 0.45);
		cursor: pointer;
	}
	.nudge-btn:hover:enabled {
		color: rgba(0, 0, 0, 0.8);
	}
	.nudge-btn:disabled {
		color: rgba(0, 0, 0, 0.15);
		cursor: default;
	}
	/* at rest past the last move: the line is all front, and the divider is
	   only there to move back up */
	.back-divider.resting::before,
	.back-divider.resting::after {
		border-top-color: rgba(0, 0, 0, 0.12);
	}
	.back-divider.resting span {
		color: rgba(0, 0, 0, 0.25);
	}
	.move-btn.current {
		background-color: var(--accent);
		color: white;
	}
	/* hover deepens whatever the row already is: grey for a plain move, a
	   stronger blue for the current one (which the grey would swallow) */
	.move-cell:hover > button.move-btn.current:enabled {
		background-color: var(--accent-hover);
	}
	.position-buttons {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px;
	}
	.position-buttons > .std-btn {
		white-space: nowrap;
	}
	/* the two steps sit right under the move list they walk, at the panel's
	   right edge like the Cancel/Save row further down */
	.step-row {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
	}
	/* the opening position's own control, apart from the arrows at the right */
	.open-here-btn {
		margin-right: auto;
		padding: 3px 10px;
		font-size: 0.8rem;
		line-height: 1.6;
		/* never onto two lines: a taller button stretches the whole row */
		white-space: nowrap;
		flex: none;
	}
	/* in the strip above the board, where the closed board says Interactive */
	.interactive-switch {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 0.8rem;
		line-height: 1.3;
		color: rgba(0, 0, 0, 0.55);
		cursor: pointer;
	}
	/* an on/off switch: a track, and a knob that crosses it */
	.switch {
		position: relative;
		width: 30px;
		height: 17px;
		padding: 0;
		border: none;
		border-radius: 999px;
		background-color: rgba(0, 0, 0, 0.25);
		cursor: pointer;
		transition: background-color 110ms ease;
	}
	.switch::after {
		content: "";
		position: absolute;
		top: 2px;
		left: 2px;
		width: 13px;
		height: 13px;
		border-radius: 50%;
		background-color: white;
		transition: transform 110ms ease;
	}
	.switch[aria-checked="true"] {
		background-color: var(--accent);
	}
	.switch[aria-checked="true"]::after {
		transform: translateX(13px);
	}
	.switch:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.open-here-btn[aria-pressed="true"] {
		background-color: var(--accent);
		border-color: var(--accent);
		color: white;
	}
	/* the move the shown board opens at: a bar at its left edge, which reads
	   on the plain row and on the current (accent) one alike */
	.move-btn.opens-here {
		box-shadow: inset 3px 0 0 #e0a100;
	}
	.step-btn {
		width: 64px;
		padding: 3px 0;
		font-size: 0.8rem;
		line-height: 1.6;
	}
	/* Its own row under the steppers: it is the one button here that takes
	   something away, and the pointer is on the steppers a lot. */
	/* the three buttons are one control on two lines, so they keep the 8px
	   the arrows keep from each other — the panel's own 10px gap sits above
	   the group, not inside it */
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		/* pinned to the panel's bottom, below the palette / scrolling move list */
		margin-top: auto;
	}
	.actions .std-btn {
		width: var(--action-btn-width);
	}
</style>
