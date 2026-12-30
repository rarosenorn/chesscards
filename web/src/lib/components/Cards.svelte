<script>
	import MenuIcon from "$lib/components/MenuIcon.svelte"
	// TODO align paragraph depending on lines
	// if single line: center 
	// if multiple line: left align
	// if more than 1 text editor and differing multi and single line: ?
	// TODO menu table arrow shortcut navigation with enter
	// TODO responsive ideas: medium deck table stacked on card table
	// small (phone) only deck and card table stacked, selected card in popover

	import { getContext, untrack, tick } from "svelte"
	import EyeIcon from "$lib/icons/Eye.svelte"
	import EyeOffIcon from "$lib/icons/EyeOff.svelte"
	import { availableAt, DEFAULT_ROLLOVER_HOUR } from "$lib/rollover.js"
	import { flip } from "svelte/animate"
	import { SvelteSet } from "svelte/reactivity"
	import { page } from "$app/state"
	import FlashcardBrowse from "$lib/components/FlashcardBrowse.svelte"
	import CardBlockEdit from "$lib/components/CardBlockEdit.svelte"
	import { cardEdits, keepUnchangedBoards } from "$lib/card-edits.svelte.js"
	import CardTypeSegments from "$lib/components/CardTypeSegments.svelte"
	import { ttGenerateText } from "$lib/tiptap-utility.js"
	import { plainLines, frontLabel } from "$lib/move-lines.js"
	import { canonicalSideJson } from "$lib/card-utils.js"
	import { deckOutline, isSeen } from "$lib/deck-tree.js"
	import { confirmModal, modalState } from "$lib/modals.svelte.js"
	import { updateCardContent, updateCardType, deleteCards } from "$lib/cards.remote.js"
	import { moveCards, listDecks, copyCards, rememberBrowseTableWidth } from "$lib/deck.remote.js"
	import { TABLE_DEFAULT, TABLE_MIN, PREVIEW_MIN, fitTable } from "$lib/browse-table.js"
	import DeckPicker from "$lib/components/DeckPicker.svelte"
	import { stayWith } from "$lib/menu-anchor.js"

	let deck = getContext("deck");
	const rolloverHour = getContext("rolloverHour") ?? (() => DEFAULT_ROLLOVER_HOUR);
	// --- the divider between the list and the preview ---
	// Dragged, or moved with the arrow keys; a double click puts it back. The
	// width is the account's (the root layout holds it), saved once let go.
	const unsavedTable = $state({ width: TABLE_DEFAULT });
	const table = getContext("browseTable") ?? unsavedTable;
	let browseContainer = $state();
	let leftPane = $state();
	let resizing = $state(null);
	// a push past what a narrow window has room for moves nothing, and leaves
	// the wider list remembered for other windows as it is
	const setTableWidth = width => {
		const fitted = fitTable(width, browseContainer.clientWidth);
		if (fitted !== leftPane.offsetWidth) table.width = fitted;
	}
	const saveTableWidth = () => rememberBrowseTableWidth(table.width).catch(() => {});
	const startResize = e => {
		if (e.button !== 0) return;
		e.preventDefault();
		e.currentTarget.setPointerCapture?.(e.pointerId);
		// from the width on screen, which a narrow window may hold below the
		// one remembered
		resizing = { x: e.clientX, width: leftPane.offsetWidth, moved: false };
	}
	const resize = e => {
		if (!resizing || (!resizing.moved && e.clientX === resizing.x)) return;
		resizing.moved = true;
		setTableWidth(resizing.width + e.clientX - resizing.x);
	}
	const endResize = () => {
		if (resizing?.moved) saveTableWidth();
		resizing = null;
	}
	// a held key moves it many times over and is saved once, as it is let go
	let movedByKey = false;
	const resizeByKey = e => {
		const step = { ArrowLeft: -20, ArrowRight: 20 }[e.key];
		if (!step || e.ctrlKey || e.metaKey || e.altKey) return;
		e.preventDefault();
		setTableWidth(leftPane.offsetWidth + step);
		movedByKey = true;
	}
	const endResizeByKey = () => {
		if (movedByKey) saveTableWidth();
		movedByKey = false;
	}
	// the default itself, not what of it a narrow window has room for: that
	// would be the width in every window after
	const resetTableWidth = () => {
		table.width = TABLE_DEFAULT;
		saveTableWidth();
	}

	// A marketplace deck can only be viewed, not edited: the whole page when
	// it is one (or a deck inside one), and its cards when it sits inside a
	// deck of the user's own.
	let readonly = $derived(deck.isMarketplace);
	const isBought = card => readonly || !!card.marketplace_deck_instance_id;

	// how the tab was left lives in the deck layout's context, so it survives
	// tab navigation within the deck
	const cardDrafts = getContext("cardDrafts");
	if (!cardDrafts.browse) {
		cardDrafts.browse = {
			// id of the card being previewed, so the tab reopens where it was left
			selectedCardId: null,
			// the sorted column and its direction, so the tab reopens sorted too
			sortColumn: "order",
			sortDescending: false
		};
	}
	const draft = cardDrafts.browse;
	// a draft written before sorting existed carries neither field
	draft.sortColumn ??= "order";
	draft.sortDescending ??= false;
	// the ids of the collapsed decks inside, kept across tab visits like the sort
	draft.collapsed ??= {};
	// the preview's back hidden, so a card can be tried as in study (nothing
	// graded); kept across tab visits like the sort
	draft.hideBack ??= false;

	// Each card's edit stays open until its Save or Cancel, whichever card is
	// selected meanwhile, and outlives leaving the deck and a reload
	// (lib/card-edits.svelte.js).
	const edits = cardEdits("browse", deck.id);
	// svelte-ignore state_referenced_locally
	edits.keepOnly(deck.cards.map(card => card.id));

	// returning to the tab reselects where it was left: the card previewed,
	// or after leaving the deck or a reload, the card last edited. Captured
	// non-reactively and mirrored below so the next visit finds it.
	// svelte-ignore state_referenced_locally
	const restoredCardId = draft.selectedCardId ?? edits.last;
	let selectedCard = $derived(
		deck.cards.find(card => card.id === restoredCardId) ?? deck.cards[0]
	);
	$effect(() => { draft.selectedCardId = selectedCard?.id ?? null; });

	let edit = $derived(selectedCard ? edits.get(selectedCard.id) : null);
	let isEditingSelected = $derived(edit != null);

	// With the back hidden each card comes up front only, until Show (or
	// Space, or its interactive boards played through) turns it. An article has no back.
	let shown = $state(false);
	$effect(() => { void selectedCard?.id; void draft.hideBack; shown = false; });
	let hidingBack = $derived(draft.hideBack && !shown && selectedCard?.card_type !== "article");
	let selectedBought = $derived(!selectedCard || isBought(selectedCard));

	const startEditing = () => edits.start(selectedCard);

	const saveCard = async (front, back) => {
		const card = selectedCard;
		const { cardType } = edits.get(card.id);
		await updateCardContent({ cardId: card.id, front, back });
		// a board the save left as it was stays where it was left in the preview
		card.front = keepUnchangedBoards(card.front, JSON.parse(front));
		card.back = keepUnchangedBoards(card.back, JSON.parse(back));
		await changeCardType(card, cardType);
		edits.end(card.id);
	}

	let searchInput = $state("");
	let searchFilter = $state("");
	let searchInputElement = $state(null);
	// the canonical front the duplicates filter matches on (add-cards' "Show
	// duplicates" link) — exact equality, boards included, unlike the text
	// search; running a search replaces it
	let dupFilter = $state(null);

	const getCardText = card =>
		[...card.front, ...(card.back ?? [])]
			.filter(block => block.type === "text")
			.map(block => plainLines(ttGenerateText(block.content)))
			.join(" ")
			.toLowerCase();

	let matchedCards = $derived(
		dupFilter
			? deck.cards.filter(card => canonicalSideJson(card.front) === dupFilter)
			: searchFilter
				? deck.cards.filter(card => getCardText(card).includes(searchFilter.toLowerCase()))
				: deck.cards
	);

	// --- the decks inside ---
	// The decks inside carry the order. They nest (lib/deck-tree.js), so the
	// deck reads as an outline: its own cards, then each deck inside it and
	// everything inside that. Any deck holds cards. The Order column reads
	// the path to the card's deck and its place there ("2.3.17"; a card of
	// the deck itself is just "17"), and with the table sorted by Order and
	// unfiltered, the rows sit grouped under collapsible, indented headers,
	// one for each deck inside.
	let outline = $derived(deckOutline(deck.decks));
	let deckIndex = $derived(new Map(outline.map((entry, index) => [entry.deck.id, index])));

	let deckCards = $derived.by(() => {
		const map = new Map(deck.decks.map(entry => [entry.id, []]));
		for (const card of [...deck.cards].sort((a, b) => a.position - b.position)) {
			map.get(card.deck_id)?.push(card);
		}
		return map;
	});
	// "2.3.17" per card — from the places in the outline, not the stored
	// positions, so a gap the server has not renumbered yet cannot show
	// through
	let orderLabels = $derived.by(() => {
		const labels = new Map();
		for (const { deck: entry, number } of outline) {
			deckCards.get(entry.id).forEach((card, index) =>
				labels.set(card.id, number ? `${number}.${index + 1}` : `${index + 1}`));
		}
		return labels;
	});

	// Moves renumber across the decks they touch, so they answer with the
	// fresh deck; land it in the shared context and re-find the selection
	// among the new card objects.
	const applyFresh = fresh => {
		const keep = selectedCard?.id;
		Object.assign(deck, fresh);
		selectedCard = deck.cards.find(card => card.id === keep) ?? deck.cards[0];
		multiSelected = new SvelteSet([...multiSelected].filter(id => deck.cards.some(card => card.id === id)));
		anchorIndex = null;
	}

	// What each sortable column sorts on. A null sorts last whichever way the
	// column runs: those rows show a dash, and a blank belongs at the end rather
	// than crowding whichever end is being read.
	const sortValues = {
		order: card => deckIndex.get(card.deck_id) * 100000 + card.position,
		front: card => frontLabel(card.front, card.back)?.toLowerCase() ?? null,
		type: card => ["basic", "puzzle", "article"].indexOf(card.card_type),
		// the due date itself, so ascending is soonest-due first — the order
		// study takes them in — with cards finished for good last
		due: card => (card.finished_at ? null : Date.parse(card.due)),
		reps: card => (card.card_type === "article" ? null : card.reps ?? 0),
		// the FSRS states run New, Learning, Review, Relearning in value order
		state: card => (card.card_type === "basic" ? card.state : null)
	};

	const compareBy = (column, descending) => (a, b) => {
		const [x, y] = [sortValues[column](a), sortValues[column](b)];
		if (x === y) return 0;
		if (x == null) return 1;
		if (y == null) return -1;
		return (x < y ? -1 : 1) * (descending ? -1 : 1);
	}

	// The headers only frame the table when it shows the deck's own order,
	// whole: a search result or another column's sort is a flat list. One
	// group per deck that shows, in outline order: its header (none for the
	// deck itself, whose cards come first) and its cards. A collapsed deck
	// keeps its header and takes everything inside it out of the table.
	let groupedRows = $derived.by(() => {
		if (draft.sortColumn !== "order" || searchFilter || dupFilter) return null;
		const groups = [];
		// the level of the collapsed deck the walk is inside, if any
		let foldedAt = null;
		for (const entry of deckOutline(deck.decks, draft.sortDescending)) {
			if (foldedAt !== null && entry.level > foldedAt) continue;
			const collapsed = entry.level > 0 && !!draft.collapsed[entry.deck.id];
			foldedAt = collapsed ? entry.level : null;
			const cards = deckCards.get(entry.deck.id);
			groups.push({ ...entry, cards: draft.sortDescending ? [...cards].reverse() : cards, collapsed });
		}
		// run backwards, the deck's own cards (the lowest numbers) come last
		if (draft.sortDescending && groups.length > 1) groups.push(groups.shift());
		return groups;
	});

	// While a reorder drag is in flight the table renders from a preview of
	// the grouped rows: the dragged cards are lifted out and a placeholder row
	// holds the slot they would drop into, so the new order is visible before
	// it is committed. filteredCards keeps reading the real groupedRows —
	// selection and arrow navigation must not see the placeholder.
	let displayGroups = $derived.by(() => {
		const drag = reorderDrag;
		if (!groupedRows || !drag?.started || !drag.over) return groupedRows;
		const placeholder = { id: "__placeholder__", placeholder: true };
		return groupedRows.map(group => {
			let cards = group.cards.filter(c => !drag.cardIds.includes(c.id));
			if (group.deck.id === drag.over.deckId) {
				cards = [...cards.slice(0, drag.over.index), placeholder, ...cards.slice(drag.over.index)];
			}
			return { ...group, cards };
		});
	});

	// A column is always sorted — Order ascending is the deck's own order, the
	// table's default. Sort is stable, so that order still decides ties.
	// Grouped, this is the visible rows: a collapsed deck's cards drop out of
	// arrow navigation and range selection with their rows.
	let filteredCards = $derived(
		groupedRows
			? groupedRows.flatMap(group => group.collapsed ? [] : group.cards)
			: [...matchedCards].sort(compareBy(draft.sortColumn, draft.sortDescending))
	);

	// a header sorts ascending, and flips direction from there; the way back to
	// the deck's order is the Order column, not a third click
	const toggleSort = column => {
		if (draft.sortColumn === column) {
			draft.sortDescending = !draft.sortDescending;
		} else {
			draft.sortColumn = column;
			draft.sortDescending = false;
		}
		multiSelected = new SvelteSet(selectedCard ? [selectedCard.id] : []);
		anchorIndex = selectedCard ? filteredCards.indexOf(selectedCard) : null;
	}

	const changeCardType = async (card, cardType) => {
		// the table's select, while the card is open: the editor's row follows,
		// or its Save would put the old type back
		const open = edits.get(card.id);
		if (open) open.cardType = cardType;
		if (card.card_type === cardType) return;
		Object.assign(card, await updateCardType({ cardId: card.id, cardType }));
	}

	const resetSelection = () => {
		multiSelected = new SvelteSet();
		anchorIndex = null;
		if (!filteredCards.includes(selectedCard)) selectedCard = filteredCards[0];
	}

	const applySearch = () => {
		searchFilter = searchInput.trim();
		dupFilter = null;
		resetSelection();
	}

	// the field's own clear, scoped to the field: it drops the typed text and
	// the applied filter together (Enter-to-apply lets the two diverge) and
	// hands focus back, so clearing is one gesture and typing can go on
	const clearSearch = () => {
		searchInput = "";
		searchFilter = "";
		resetSelection();
		searchInputElement?.focus();
	}

	// filter to the cards whose front exactly equals this card's — the card a
	// stale link points at may be gone, in which case nothing is filtered
	const applyDupFilter = cardId => {
		const card = deck.cards.find(c => c.id === cardId);
		if (!card) return;
		dupFilter = canonicalSideJson(card.front);
		searchInput = "";
		searchFilter = "";
		resetSelection();
	}

	const clearDupFilter = () => {
		dupFilter = null;
		resetSelection();
	}

	// ?q= opens the tab on a search, ?dupOf= on the exact-duplicates filter
	// (add-cards' "Show duplicates" link), over whatever card the last visit
	// left selected. The URL is the only thing the effect watches — the search
	// box is touched inside untrack, and the params applied are remembered —
	// so arriving again with a different param filters again, while editing
	// the box, which changes no URL, is left alone.
	let appliedQuery = null;
	let appliedDupOf = null;
	$effect(() => {
		const q = page.url.searchParams.get("q");
		const dupOf = page.url.searchParams.get("dupOf");
		untrack(() => {
			if (dupOf !== appliedDupOf) {
				appliedDupOf = dupOf;
				if (dupOf !== null) {
					applyDupFilter(dupOf);
					return;
				}
			}
			if (q === appliedQuery) return;
			appliedQuery = q;
			if (q === null) return;
			searchInput = q;
			applySearch();
		});
	});

	// multi-selection is separate from selectedCard (the previewed card)
	let multiSelected = $state(new SvelteSet());
	let anchorIndex = $state(null);
	let dragging = $state(false);

	const selectRange = (from, to) => {
		const [a, b] = from < to ? [from, to] : [to, from];
		multiSelected = new SvelteSet(filteredCards.slice(a, b + 1).map(c => c.id));
	}

	const handleRowMouseDown = (e, card, index) => {
		if (e.button !== 0) return;
		selectedCard = card;
		if (e.shiftKey && anchorIndex !== null) {
			selectRange(anchorIndex, index);
		} else if (e.ctrlKey || e.metaKey) {
			if (multiSelected.has(card.id)) multiSelected.delete(card.id);
			else multiSelected.add(card.id);
			anchorIndex = index;
		} else {
			multiSelected = new SvelteSet([card.id]);
			anchorIndex = index;
			dragging = true;
		}
	}

	const handleRowMouseEnter = index => {
		if (dragging) selectRange(anchorIndex, index);
	}

	// --- reordering ---
	// The Order cell is the handle: a drag from it lifts the selection (or its
	// own row) out of the table — a ghost chip rides the cursor, a placeholder
	// row holds the slot the cards would drop into, and the other rows slide
	// around it live. A plain click on it opens the order for typing ("3.3" —
	// the deck inside, then the place in it). A drop is a move in the deck's own order,
	// so the table has to be showing that order, whole and the way it runs:
	// the grouped view (Order, unfiltered), ascending, where the slots read
	// the way the numbers do. The grip goes by the same rule — a table that
	// cannot be dragged shows no handle to drag by — and the Order header
	// says so for anyone who came looking for one.
	let reorderDrag = $state(null);
	let orderEdit = $state(null);
	let canReorder = $derived(!readonly && !!groupedRows && !draft.sortDescending);

	const handleOrderMouseDown = (e, card) => {
		if (e.button !== 0 || !canReorder || isBought(card)) return;
		e.stopPropagation();
		// this handler both stops the event reaching the window and prevents
		// the default, so an order input open on another row would neither be
		// told to close nor lose focus on its own: close it here
		commitOrderEdit();
		e.preventDefault();
		// The drag leaves the selection alone. Elsewhere (Finder, Linear) the
		// dragged row would take the selection with it, but here the
		// selection also decides which card the pane beside the table shows:
		// reordering a row would swap what you are reading.
		//
		// A selection carries as one only while its rows are a run: dropping
		// a scattered set would close the gaps between them, which is a
		// different edit from the one a drag looks like it is making. Ctrl
		// past a gap and the drag falls back to the row under the cursor.
		const selected = filteredCards.filter(c => multiSelected.has(c.id));
		const contiguous = selected.length > 0 && selected.every((c, i) =>
			i === 0 || filteredCards.indexOf(c) === filteredCards.indexOf(selected[i - 1]) + 1
		);
		const cardIds = multiSelected.has(card.id) && contiguous && !selected.some(isBought)
			? selected.map(c => c.id)
			: [card.id];
		reorderDrag = {
			cardIds, card, started: false,
			startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY,
			// the placeholder holds the whole load: every row being carried,
			// so the gap is the size of what would drop into it
			rowHeight: cardIds
				.map(id => document.querySelector(`[data-card-row="${id}"]`)?.getBoundingClientRect().height ?? 0)
				.reduce((a, b) => a + b, 0),
			over: null, initial: null
		};
	}

	const handleWindowMouseMove = e => {
		if (!reorderDrag) return;
		reorderDrag.x = e.clientX;
		reorderDrag.y = e.clientY;
		if (reorderDrag.started) {
			// Off the list entirely: the slot goes back to the one the cards
			// were lifted from, so letting go out there puts them back rather
			// than leaving them at whichever row the cursor last crossed.
			// Inside it, a cursor on a row has had that row's own handler run
			// for this event already and is left alone — anywhere else in
			// there (past the last row, in the padding beside them) is still
			// a drop, taken against the nearest row rather than a departure.
			// The slot itself is left alone too: the cursor resting on it is
			// the drop it shows, and in an empty deck it is the only row
			// there is — the nearest card would be another deck's.
			if (!tableContainer?.contains(e.target)) {
				setDragOver(reorderDrag.initial.deckId, reorderDrag.initial.index);
			} else if (!e.target?.closest?.("tr[data-card-row], tr.subdeck-row, tr.placeholder-row")) {
				reslotUnderCursor();
			}
			return;
		}
		if (Math.abs(e.clientX - reorderDrag.startX) + Math.abs(e.clientY - reorderDrag.startY) > 5) {
			// the placeholder opens at the dragged card's own slot, so the
			// table holds still until the cursor actually moves somewhere
			const deckList = deckCards.get(reorderDrag.card.deck_id);
			const index = deckList
				.slice(0, deckList.findIndex(c => c.id === reorderDrag.card.id))
				.filter(c => !reorderDrag.cardIds.includes(c.id)).length;
			reorderDrag.initial = { deckId: reorderDrag.card.deck_id, index };
			reorderDrag.over = { ...reorderDrag.initial };
			reorderDrag.started = true;
			autoScrollFrame ??= requestAnimationFrame(autoScrollStep);
		}
	}

	const setDragOver = (deckId, index) => {
		const over = reorderDrag.over;
		if (over && over.deckId === deckId && over.index === index) return;
		reorderDrag.over = { deckId, index };
	}

	const slotForRow = (rowEl, card, clientY) => {
		// the midpoint must come from the row's layout slot: mid-flip the rect
		// is translated, and reading it would re-slot against a moving target
		const rect = rowEl.getBoundingClientRect();
		const transform = new DOMMatrixReadOnly(getComputedStyle(rowEl).transform);
		const top = rect.top - transform.m42;
		const before = clientY < top + rect.height / 2;
		const list = deckCards.get(card.deck_id).filter(c => !reorderDrag.cardIds.includes(c.id));
		setDragOver(card.deck_id, list.findIndex(c => c.id === card.id) + (before ? 0 : 1));
	}

	// a marketplace deck's cards are no place to drop the user's own
	const handleRowDragOver = (e, card) => {
		if (!reorderDrag?.started || reorderDrag.cardIds.includes(card.id) || isBought(card)) return;
		slotForRow(e.currentTarget, card, e.clientY);
	}

	// The slot when no row's own handler has spoken for the cursor: the list is
	// scrolling under a still pointer, or the pointer is inside the list but on
	// no row — under the last one, beside them in the padding. The nearest row
	// by height takes it, so a drag carried past the end of the list drops at
	// the end rather than reading as having left.
	const reslotUnderCursor = () => {
		const rows = [...(tableContainer?.querySelectorAll("tr[data-card-row]") ?? [])];
		if (!rows.length) return;
		const y = reorderDrag.y;
		const row = rows.find(r => r.getBoundingClientRect().bottom >= y) ?? rows[rows.length - 1];
		const card = deck.cards.find(c => c.id === row.dataset.cardRow);
		if (card && !reorderDrag.cardIds.includes(card.id) && !isBought(card)) slotForRow(row, card, y);
	}

	// Held near the top or bottom edge, the list scrolls itself: without this
	// a card cannot be dragged past the rows the window happens to show, and
	// a long deck can only be reordered by typing the numbers. Speed rises
	// with how far into the edge band the cursor is.
	const EDGE_BAND = 48;
	const EDGE_SPEED = 16;
	let tableContainer = $state(null);
	let tableScroller = $state(null);
	let autoScrollFrame = null;

	const autoScrollStep = () => {
		autoScrollFrame = null;
		if (!reorderDrag?.started || !tableContainer) return;
		const box = tableContainer.getBoundingClientRect();
		const y = reorderDrag.y;
		const into = y < box.top + EDGE_BAND
			? -(box.top + EDGE_BAND - y)
			: y > box.bottom - EDGE_BAND
				? y - (box.bottom - EDGE_BAND)
				: 0;
		if (into) {
			const before = tableScroller.scrollTop;
			tableScroller.scrollTop += Math.sign(into)
				* Math.ceil(EDGE_SPEED * Math.min(1, Math.abs(into) / EDGE_BAND));
			if (tableScroller.scrollTop !== before) reslotUnderCursor();
		}
		autoScrollFrame = requestAnimationFrame(autoScrollStep);
	}



	// over a header, the cards would go to the front of that deck — unless
	// it is a marketplace deck's
	const handleHeaderDragOver = group => {
		if (!reorderDrag?.started || group.deck.bought) return;
		setDragOver(group.deck.id, 0);
	}

	const finishReorderDrag = async () => {
		const drag = reorderDrag;
		if (!drag) return;
		if (!drag.started) {
			reorderDrag = null;
			openOrderEdit(drag.card);
			return;
		}
		// dropped back where it was lifted from: nothing to commit
		const unmoved = !drag.over
			|| (drag.over.deckId === drag.initial.deckId && drag.over.index === drag.initial.index);
		if (unmoved) {
			reorderDrag = null;
			return;
		}
		// The drop lands at once: the same order the preview was showing is
		// written into the deck here, and the drag ends. Waiting on the
		// server first read as the row snapping home and then jumping, or —
		// once the lifted state was held across the wait — as a pause before
		// anything moved. The request goes out behind it and its answer,
		// which renumbers the whole deck, lands on top.
		// where every card stood before the optimistic move, so a refused
		// request can put them all back: the table snapping to the old order
		// is the only honest answer to a move the server did not make
		const before = deck.cards.map(card => ({ card, deck_id: card.deck_id, position: card.position }));
		applyLocalMove(drag);
		reorderDrag = null;
		try {
			applyFresh(await moveCards({
				deckId: deck.id, cardIds: drag.cardIds, targetDeckId: drag.over.deckId, index: drag.over.index
			}));
		} catch (err) {
			for (const was of before) {
				was.card.deck_id = was.deck_id;
				was.card.position = was.position;
			}
			throw err;
		}
	}

	// the preview's order, written into the cards themselves: each deck
	// renumbered 1..n the way the server will, so the table settles into the
	// dropped order without waiting to be told
	const applyLocalMove = drag => {
		const carried = deck.cards.filter(card => drag.cardIds.includes(card.id));
		for (const entry of deck.decks) {
			let cards = deck.cards
				.filter(card => card.deck_id === entry.id && !drag.cardIds.includes(card.id))
				.sort((a, b) => a.position - b.position);
			if (entry.id === drag.over.deckId) {
				cards = [...cards.slice(0, drag.over.index), ...carried, ...cards.slice(drag.over.index)];
			}
			cards.forEach((card, i) => {
				card.deck_id = entry.id;
				card.position = i + 1;
			});
		}
	}

	const openOrderEdit = card => {
		orderEdit = { cardId: card.id, value: orderLabels.get(card.id) };
	}

	// "3.3" makes the card the third of the deck numbered 3, pushing the rest
	// along ("3.2.3" the third of 3's second deck, a plain "3" the third of
	// the deck itself); anything unparsable, a deck that is not there or is a
	// marketplace deck's, or an out-of-range place falls back to the order as
	// it stands.
	const commitOrderEdit = async () => {
		const edit = orderEdit;
		orderEdit = null;
		if (!edit || edit.value === orderLabels.get(edit.cardId)) return;
		const target = orderPlace(edit.value, edit.cardId);
		if (!target) return;
		applyFresh(await moveCards({
			deckId: deck.id, cardIds: [edit.cardId], targetDeckId: target.deckId, index: target.index
		}));
	}

	const orderPlace = (value, cardId) => {
		const match = value.trim().match(/^(?:(\d+(?:\.\d+)*)\.)?(\d+)$/);
		if (!match) return null;
		const target = outline.find(entry => entry.number === (match[1] ?? ""))?.deck;
		if (!target || target.bought) return null;
		const place = Number(match[2]);
		const others = deckCards.get(target.id).filter(c => c.id !== cardId);
		if (place < 1 || place > others.length + 1) return null;
		return { deckId: target.id, index: place - 1 };
	}

	const selectedIds = () => filteredCards.filter(c => multiSelected.has(c.id) && !isBought(c)).map(c => c.id);

	// to the end of a deck, this one, one inside it or another altogether:
	// the cards themselves go, progress and history with them
	const moveSelected = async targetDeckId => {
		const cardIds = selectedIds();
		if (cardIds.length === 0) return;
		applyFresh(await moveCards({ deckId: deck.id, cardIds, targetDeckId, index: null }));
	}

	// copies are new cards, at the end of the deck
	const copySelected = async targetDeckId => {
		const cardIds = selectedIds();
		if (cardIds.length === 0) return;
		applyFresh(await copyCards({ deckId: deck.id, cardIds, targetDeckId }));
	}

	let cardPane = $state(null);

	// Picking a card hands the keyboard to its first board with moves, so
	// the arrows step the line without a click on the board first. The board
	// asks for focus itself as it arrives, but a click on a row focuses the
	// table too, and which lands last is a race; this settles it after the
	// click by focusing whatever the preview offered as its focus target.
	$effect(() => {
		const id = selectedCard?.id;
		if (!id) return;
		tick().then(() => {
			if (selectedCard?.id !== id) return;
			const active = document.activeElement;
			if (active && (active.tagName === "INPUT" || active.isContentEditable)) return;
			cardPane?.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
		});
	});

	// { x, y } where the context menu is open, or null
	let contextMenu = $state(null);
	// the user's own decks as an outline, asked for when the menu opens
	let deckNames = $state([]);

	// Move to and Copy to pick the deck in a popup, as My flashcards' Move to
	// does: the tree closed but for the way down to the card's own deck
	let picking = $state({ to: undefined, open: new SvelteSet() });
	const pickDeck = async (verb, act) => {
		contextMenu = null;
		const decks = deckNames;
		const at = decks.findIndex(entry => entry.id === selectedCard?.deck_id);
		const above = [];
		for (let i = at - 1, level = decks[at]?.level ?? 0; i >= 0 && level > 0; i--) {
			if (decks[i].level < level) { above.push(decks[i].id); level = decks[i].level; }
		}
		picking = { to: undefined, open: new SvelteSet(above) };
		if (!await confirmModal({ title: `${verb} ${cardsNoun}`, body: pickerField, width: 770, tall: true, confirmLabel: verb })) return;
		if (picking.to == null) return;
		await act(picking.to);
	}
	let cardsNoun = $derived(multiSelected.size > 1 ? `${multiSelected.size} cards` : "card");

	// a marketplace deck's cards are not the user's to move, copy or delete
	const handleRowContextMenu = (e, card, index) => {
		if (isBought(card)) return;
		e.preventDefault();
		// right-clicking outside the current selection selects the clicked row instead
		if (!multiSelected.has(card.id)) {
			selectedCard = card;
			multiSelected = new SvelteSet([card.id]);
			anchorIndex = index;
		}
		contextMenu = { anchor: e.currentTarget, x: e.clientX, y: e.clientY };
		listDecks().then(names => deckNames = names).catch(() => {});
	}

	const deleteCardsByIds = async ids => {
		// a selection of a marketplace deck's cards alone has nothing of the
		// user's to delete
		if (ids.length === 0) return;
		const confirmed = await confirmModal({
			title: ids.length === 1 ? "Delete card" : `Delete ${ids.length} cards`,
			message: ids.length === 1
				? "This permanently deletes the card and its progress."
				: `This permanently deletes these ${ids.length} cards and their progress.`,
			confirmLabel: "Delete",
			danger: true
		});
		if (!confirmed) return;
		const index = filteredCards.indexOf(selectedCard);
		await deleteCards({ cardIds: ids });
		deck.cards = deck.cards.filter(card => !ids.includes(card.id));
		multiSelected = new SvelteSet();
		anchorIndex = null;
		edits.end(ids);
		selectedCard = filteredCards[Math.max(0, Math.min(index, filteredCards.length - 1))] ?? deck.cards[0];
	}


	const stateNames = ["new", "learning", "review", "relearning"];
	const typeNames = { basic: "Basic", puzzle: "Puzzle", article: "Article" };

	// the day the card arrives, which for a day-scale card is its rollover
	// day — a card due at 2am belongs to the day that began at 4am the
	// morning before, and listing its raw date would name the wrong one
	const dueDay = card => new Date(availableAt(card, rolloverHour())).toLocaleDateString();

	const formatDue = card => {
		if (card.finished_at) return null;
		return isSeen(card) ? dueDay(card) : "new";
	}

	// The keys the page claims (e, Up/Down, Delete) belong to a focused field
	// first — including the type dropdown, whose own arrows pick the type
	const inField = el =>
		el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT"
			|| el.isContentEditable;

	// Ctrl/Cmd+Up/Down move through the cards; plain Up/Down are the
	// preview board's. Page-level, not on the table: the preview's boards
	// take focus when clicked or scrolled, and from there the table is not
	// an ancestor, so a listener on it would never see the keys.
	const navigateCards = e => {
		const from = filteredCards.indexOf(selectedCard);
		let to;
		if (e.key === "ArrowUp") to = Math.max(from - 1, 0);
		else if (e.key === "ArrowDown") to = Math.min(from + 1, filteredCards.length - 1);
		else return;
		e.preventDefault();
		if (filteredCards.length === 0) return;
		selectedCard = filteredCards[to];
		// Shift sweeps from the anchor the way it does with the mouse: the
		// row the selection was started at stays put and the arrows drag the
		// far end over it. Without shift the anchor moves along too.
		if (e.shiftKey) {
			if (anchorIndex === null) anchorIndex = Math.max(from, 0);
			selectRange(anchorIndex, to);
			return;
		}
		multiSelected = new SvelteSet([selectedCard.id]);
		anchorIndex = to;
	}
</script>

<svelte:window
	onmouseup={() => { dragging = false; finishReorderDrag(); }}
	onmousemove={handleWindowMouseMove}
	onmousedown={() => { contextMenu = null; commitOrderEdit(); }}
	onkeydown={e => {
		if (modalState.current) return;
		if (e.key === "Escape") {
			contextMenu = null;
			reorderDrag = null;
			orderEdit = null;
		} else if (
			e.key === "e" && !e.ctrlKey && !e.metaKey && !e.altKey &&
			!selectedBought && !isEditingSelected &&
			!inField(e.target)
		) {
			e.preventDefault();
			startEditing();
		} else if (
			(e.key === "ArrowUp" || e.key === "ArrowDown") && (e.ctrlKey || e.metaKey) && !e.altKey &&
			selectedCard && !isEditingSelected && !inField(e.target)
		) {
			navigateCards(e);
		} else if (
			e.key === " " && hidingBack && !e.ctrlKey && !e.metaKey && !e.altKey &&
			selectedCard && !isEditingSelected && !inField(e.target)
		) {
			e.preventDefault();
			shown = true;
		} else if (
			(e.key === "h" || e.key === "H") && draft.hideBack && shown && !e.ctrlKey && !e.metaKey && !e.altKey &&
			!isEditingSelected && !inField(e.target)
		) {
			shown = false;
		} else if (
			// in the card's editor too, but not from its text or a board in it
			e.key === "Delete" && !selectedBought && !e.defaultPrevented &&
			!inField(e.target) && !e.target.closest?.(".ProseMirror")
		) {
			e.preventDefault();
			deleteCardsByIds(multiSelected.size > 0 ? selectedIds() : [selectedCard.id]);
		}
	}}
/>

{#snippet pickerField()}
	<DeckPicker decks={deckNames} bind:chosen={picking.to} open={picking.open} />
{/snippet}

{#if contextMenu}
	<div
		class="context-menu menu-panel"
		role="menu"
		tabindex="-1"
		use:stayWith={contextMenu}
		onmousedown={e => e.stopPropagation()}
	>
		{#if multiSelected.size === 1}
			<button
				onclick={() => {
					contextMenu = null;
					if (!isEditingSelected) startEditing();
				}}
			>
				<MenuIcon name="edit" />Edit card
			</button>
			{#if deckNames.length > 0}
				<div class="menu-separator" role="separator"></div>
			{/if}
		{/if}
		<!-- every deck of the user's own: the end of this one or of one inside
		     it, or another altogether (a copy into the card's own deck is a
		     duplicate) -->
		{#if deckNames.length > 0}
			<button onclick={() => pickDeck("Move", moveSelected)}><MenuIcon name="move" />Move to</button>
			<button onclick={() => pickDeck("Copy", copySelected)}><MenuIcon name="copy" />Copy to</button>
		{/if}
		<div class="menu-separator" role="separator"></div>
		<button
			onclick={() => {
				contextMenu = null;
				deleteCardsByIds(selectedIds());
			}}
		>
			<MenuIcon name="delete" />{multiSelected.size > 1 ? `Delete ${multiSelected.size} cards` : "Delete card"}
		</button>
	</div>
{/if}

{#if reorderDrag?.started}
	<!-- rides the cursor; pointer-events off so the rows underneath keep
	     seeing the mousemoves that place the drop slot -->
	<div class="drag-ghost" style="left: {reorderDrag.x + 14}px; top: {reorderDrag.y + 10}px">
		{reorderDrag.cardIds.length > 1
			? `${reorderDrag.cardIds.length} cards`
			: (frontLabel(reorderDrag.card.front, reorderDrag.card.back) ?? "{{chessboard}}")}
	</div>
{/if}

<div
	class="browse-container"
	class:reordering={!!reorderDrag?.started}
	class:resizing={!!resizing}
	bind:this={browseContainer}
	style:--table-width="{table.width}px"
	style:--table-min="{TABLE_MIN}px"
	style:--preview-min="{PREVIEW_MIN}px"
>
	<div class="left-pane" bind:this={leftPane}>
		<div class="search-row">
			<div class="search-field">
				<input
					class="search-input"
					placeholder="Search cards"
					bind:this={searchInputElement}
					bind:value={searchInput}
					onkeydown={e => {
						if (e.key === "Enter") applySearch();
						else if (e.key === "Escape" && (searchInput || searchFilter)) clearSearch();
					}}
				/>
				<!-- shown only when there is something to clear: typed text, or
				     a search still filtering the table -->
				{#if searchInput || searchFilter}
					<button class="search-clear" onclick={clearSearch} aria-label="Clear the search">&times;</button>
				{/if}
			</div>
			{#if dupFilter}
				<button class="dup-chip" onclick={clearDupFilter} aria-label="Clear the exact-duplicates filter">
					Exact duplicates <span class="dup-chip-x" aria-hidden="true">×</span>
				</button>
			{/if}
		</div>
		<div class="table-container" bind:this={tableContainer}>
		<div class="scroll-pane" bind:this={tableScroller} style="overscroll-behavior: none">
		<!-- svelte-ignore a11y_autofocus -- table is the page's primary interaction target; focus enables arrow-key nav immediately -->
		<table
			role="grid"
			tabindex="0"
			autofocus
		>
			<thead>
				<tr>
					{#each [["order", "Order", "col-order"], ["front", "Front", ""], ["type", "Type", "col-type"], ["due", "Due", "col-due"], ["reps", "Reps", "col-reps"], ["state", "State", "col-state"]] as [column, label, cls]}
						<th
							class={cls}
							aria-sort={draft.sortColumn !== column
								? "none"
								: draft.sortDescending ? "descending" : "ascending"}
						>
							<button class="sort-btn" onclick={() => toggleSort(column)}>
								<span class="sort-label">
									{label}
									{#if column === "order" && !readonly}
										<!-- the drag has conditions and no other sign of them:
										     the handle it wants is simply absent until they hold -->
										<span
											class="col-info"
											title="Drag to reorder cards. Possible when cards are sorted ascending by order and not filtered"
										>
											<svg viewBox="0 0 16 16" aria-hidden="true">
												<circle cx="8" cy="8" r="7.1" fill="none" stroke="currentColor" stroke-width="1.4"/>
												<circle cx="8" cy="4.5" r="1.05" fill="currentColor"/>
												<rect x="7.1" y="6.7" width="1.8" height="5.4" rx="0.9" fill="currentColor"/>
											</svg>
										</span>
									{/if}
								</span>
								{#if draft.sortColumn === column}
									<span class="sort-arrow" class:descending={draft.sortDescending}></span>
								{/if}
							</button>
						</th>
					{/each}
				</tr>
			</thead>
			<!-- a column with nothing to say for this card: a plain hyphen,
			     sitting where the value it stands in for would -->
			{#snippet cellOrDash(value)}
				{#if value == null}
					<span class="empty-cell">-</span>
				{:else}
					{value}
				{/if}
			{/snippet}
			{#snippet cardCells(card)}
				{@const indicator = frontLabel(card.front, card.back)}
				{@const boardCount = card.front.find(block => block.type === "chessboards")?.content.length ?? 0}
					<!-- the Order cell is the reorder handle: drag moves the row,
					     a plain click opens the number for typing. The grip
					     leading the row says so — the cell looked like a
					     plain number, and nothing invited the drag. -->
					<td
						class="col-order"
						class:order-handle={canReorder && !isBought(card)}
						onmousedown={orderEdit?.cardId === card.id ? undefined : e => handleOrderMouseDown(e, card)}
					>
						{#if orderEdit?.cardId === card.id}
							<!-- svelte-ignore a11y_autofocus -- the input exists because the user just clicked here -->
							<input
								class="order-input"
								autofocus
								bind:value={() => orderEdit?.value ?? "", value => { if (orderEdit) orderEdit.value = value; }}
								onmousedown={e => e.stopPropagation()}
								onblur={commitOrderEdit}
								onkeydown={e => {
									if (e.key === "Enter") commitOrderEdit();
									if (e.key === "Escape") orderEdit = null;
									e.stopPropagation();
								}}
							/>
						{:else}
							{#if canReorder && !isBought(card)}
								<svg class="grip" viewBox="0 0 6 10" aria-hidden="true">
									<circle cx="1" cy="1" r="1"/><circle cx="5" cy="1" r="1"/>
									<circle cx="1" cy="5" r="1"/><circle cx="5" cy="5" r="1"/>
									<circle cx="1" cy="9" r="1"/><circle cx="5" cy="9" r="1"/>
								</svg>
							{/if}
							{orderLabels.get(card.id)}
						{/if}
					</td>
					<td>
						{#if indicator}
							{indicator}
						{:else}
							<span class="board-only">{boardCount > 1 ? "{{chessboards}}" : "{{chessboard}}"}</span>
						{/if}
					</td>
					<td class:type-cell={!isBought(card)}>
						{#if isBought(card)}
							{typeNames[card.card_type]}
						{:else}
							<!-- the press is kept off the row: picking a type is not
							     selecting or sweeping through cards -->
							<select
								class="type-select"
								value={card.card_type}
								onmousedown={e => e.stopPropagation()}
								onchange={e => changeCardType(card, e.currentTarget.value)}
							>
								<option value="basic">Basic</option>
								<option value="puzzle">Puzzle</option>
								<option value="article">Article</option>
							</select>
						{/if}
					</td>
					<td>{@render cellOrDash(formatDue(card))}</td>
					<td>{@render cellOrDash(card.card_type === "article" ? null : card.reps ?? 0)}</td>
					<td>{@render cellOrDash(card.card_type === "basic" ? stateNames[card.state] : null)}</td>
			{/snippet}
			<tbody>
				{#if displayGroups}
					{#each displayGroups as group (group.deck.id)}
						<!-- a deck inside under its header; the deck's own cards
						     come first, framed by nothing, so a deck with none
						     inside reads as one list -->
						{#if group.level > 0}
						<tr
							class="subdeck-row"
							data-subdeck-row={group.deck.id}
							class:drop-into={reorderDrag?.started && reorderDrag.over?.deckId === group.deck.id && group.collapsed}
							onmousemove={() => handleHeaderDragOver(group)}
						>
							<td colspan="6">
								<!-- the header steps in with its depth; the card rows
								     under it keep to the table's columns -->
								<div class="subdeck-head" style:padding-left="{(group.level - 1) * 18}px">
									<button class="subdeck-toggle" onmousedown={e => e.stopPropagation()} onclick={() => draft.collapsed[group.deck.id] = !group.collapsed}>
										<span class="collapse-arrow" class:collapsed={group.collapsed}></span>
										<span class="subdeck-name">{group.deck.name}</span>
									</button>
								</div>
							</td>
						</tr>
						{/if}
						{#if !group.collapsed}
							{#each group.cards as item (item.id)}
								<!-- one tr for card and placeholder alike: the animate
								     directive must sit directly under the keyed each -->
								<tr
									data-card-row={item.placeholder ? undefined : item.id}
									animate:flip={{ duration: reorderDrag?.started ? 150 : 0 }}
									class:placeholder-row={item.placeholder}
									class:active={!item.placeholder && item.id === selectedCard?.id}
									class:multi-selected={!item.placeholder && multiSelected.has(item.id)}
									onmousedown={item.placeholder ? undefined : e => handleRowMouseDown(e, item, filteredCards.indexOf(item))}
									onmouseenter={item.placeholder ? undefined : () => handleRowMouseEnter(filteredCards.indexOf(item))}
									onmousemove={item.placeholder ? undefined : e => handleRowDragOver(e, item)}
									oncontextmenu={item.placeholder ? undefined : e => handleRowContextMenu(e, item, filteredCards.indexOf(item))}
								>
									{#if item.placeholder}
										<td class="placeholder-cell" colspan="6" style="height: {reorderDrag?.rowHeight}px"></td>
									{:else}
										{@render cardCells(item)}
									{/if}
								</tr>
							{/each}
						{/if}
					{/each}
				{:else}
					{#each filteredCards as card (card.id)}
						<tr
							class:active={card.id === selectedCard?.id}
							class:multi-selected={multiSelected.has(card.id)}
							onmousedown={e => handleRowMouseDown(e, card, filteredCards.indexOf(card))}
							onmouseenter={() => handleRowMouseEnter(filteredCards.indexOf(card))}
							oncontextmenu={e => handleRowContextMenu(e, card, filteredCards.indexOf(card))}
						>
							{@render cardCells(card)}
						</tr>
					{/each}
				{/if}
			</tbody>
		</table>
		</div>
		</div>
	</div>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -- a separator that moves is a control -->
	<div
		class="divider"
		role="separator"
		tabindex="0"
		aria-orientation="vertical"
		aria-label="Card list width"
		aria-valuenow={table.width}
		aria-valuemin={TABLE_MIN}
		onpointerdown={startResize}
		onpointermove={resize}
		onpointerup={endResize}
		onpointercancel={endResize}
		ondblclick={resetTableWidth}
		onkeydown={resizeByKey}
		onkeyup={endResizeByKey}
		onblur={endResizeByKey}
	></div>
	<div class="selected-card-container" bind:this={cardPane}>
		<div class="scroll-pane" style="padding: 0 24px">
		{#if selectedCard}
			{#if edit}
				<div class="card-edit">
					<div class="edit-type-row">
						<span id="cards-edit-type-label">Type</span>
						<CardTypeSegments value={edit.cardType} onchoose={type => edit.cardType = type} labelledby="cards-edit-type-label" />
					</div>
					{#key selectedCard.id}
						<CardBlockEdit
							card={selectedCard}
							article={edit.cardType === "article"}
							session={edit.session}
							onChange={() => edits.changed(selectedCard.id)}
							onSave={saveCard}
							onCancel={() => edits.end(selectedCard.id)}
						/>
					{/key}
				</div>
			{/if}
			<!-- the card fills the pane's height down to its toolbar; kept, out
			     of sight, while the card is in its editor: Cancel, or a Save
			     that leaves its boards as they were, finds them where they
			     were left -->
			<div class="preview-stack" hidden={!!edit}>
				<FlashcardBrowse card={selectedCard} hidden={hidingBack} onReveal={() => shown = true} />
				<div class="card-toolbar">
					<!-- Show and Hide as study has them, in the one place -->
					{#if hidingBack}
						<button class="std-btn show-btn" title="Shortcut key: Space" onclick={() => shown = true}>Show</button>
					{:else if draft.hideBack && shown}
						<button class="std-btn show-btn" title="Shortcut key: h" onclick={() => shown = false}>Hide</button>
					{/if}
					<div class="toolbar-end">
						<button
							class="std-btn back-toggle"
							aria-pressed={draft.hideBack}
							onclick={() => draft.hideBack = !draft.hideBack}
						>
							{#if draft.hideBack}<EyeOffIcon />{:else}<EyeIcon />{/if}
							<span>Toggle hide</span>
						</button>
						{#if !selectedBought}
							<button class="std-btn" onclick={startEditing}>Edit card</button>
						{/if}
					</div>
				</div>
				</div>
		{/if}
		</div>
	</div>
</div>

<style>
	:global(main:has(> .browse-container)) {
		display: flex;
		flex-direction: column;
		height: calc(100vh - 72px);
		min-height: 0;
		padding-bottom: 0;
	}
	.browse-container {
		display: flex;
		flex-grow: 1;
		min-height: 0;
	}
	.left-pane {
		background-color: white;
		border-right: 1px solid #dcdcdc;
		position: relative;
		height: 100%;
		box-sizing: border-box;
		width: var(--table-width);
		max-width: max(var(--table-min), 100% - var(--preview-min));
		flex-shrink: 0;
		display: flex;
		flex-direction: column;
	}
	/* drawn by the list's own edge line; what takes the pointer is wider,
	   and lies over the preview's empty margin so it covers no scrollbar */
	.divider {
		position: relative;
		z-index: 2;
		flex: none;
		width: 9px;
		margin-right: -9px;
		cursor: col-resize;
		touch-action: none;
	}
	.divider::before {
		content: "";
		position: absolute;
		inset: 0 auto 0 -2px;
		width: 3px;
		background-color: transparent;
		transition: background-color 110ms ease;
	}
	.divider:hover::before,
	.divider:focus-visible::before,
	.resizing .divider::before {
		background-color: var(--accent);
	}
	.divider:focus-visible {
		outline: none;
	}
	/* the cursor stays while the pointer runs ahead of the divider */
	.browse-container.resizing,
	.browse-container.resizing * {
		cursor: col-resize;
		user-select: none;
	}
	/* The search sits on the page's grey, as the tab strip above does, and the
	   white starts at the table: white here ran into the white tabs. */
	.search-row {
		background-color: #efefef;
		flex: none;
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 6px 8px;
		border-bottom: 1px solid #dcdcdc;
	}
	.search-field {
		flex: 1;
		position: relative;
		display: flex;
		min-width: 0;
	}
	/* the active duplicates filter, worn as a pill the click removes */
	.dup-chip {
		flex: none;
		margin: 0;
		padding: 3px 10px;
		border: 1px solid #ccc;
		border-radius: 999px;
		background-color: white;
		font-size: 0.85rem;
		white-space: nowrap;
		cursor: pointer;
	}
	.dup-chip:hover {
		background-color: #e8e8e8;
	}
	.dup-chip-x {
		margin-left: 2px;
		color: rgba(0, 0, 0, 0.55);
	}
	/* small and faint until used: the table is what the page is for */
	.search-input {
		width: 100%;
		box-sizing: border-box;
		margin: 0;
		padding: 3px 24px 3px 26px;
		border: 1px solid #dcdcdc;
		border-radius: 4px;
		font-size: 0.85rem;
		background-color: white;
		background-image: url("data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='%23888' stroke-width='1.7' stroke-linecap='round'%3E%3Ccircle cx='6.8' cy='6.8' r='4.6'/%3E%3Cpath d='M10.3 10.3 14 14'/%3E%3C/svg%3E");
		background-repeat: no-repeat;
		background-position: left 8px center;
		background-size: 12px 12px;
	}
	/* the accent border the text editors take on focus, and no wider, so the
	   field never nudges the table below */
	.search-input:focus {
		outline: none;
		border-color: var(--accent);
	}
	/* inside the field's right edge, over the text's own padding, so clearing
	   belongs to the field rather than adding a control beside it */
	.search-clear {
		position: absolute;
		top: 1px;
		right: 1px;
		bottom: 1px;
		width: 24px;
		margin: 0;
		padding: 0;
		border: none;
		background: none;
		color: rgba(0, 0, 0, 0.55);
		font-size: 1.05rem;
		line-height: 1;
		cursor: pointer;
	}
	.search-clear:hover {
		color: #262626;
	}
	.table-container {
		flex-grow: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	/* the list and the preview scroll with the browser's own scrollbar, not
	   the drawn one that stays up (ScrollArea) */
	.scroll-pane {
		flex: 1 1 auto;
		min-height: 0;
		overflow-x: hidden;
		overflow-y: auto;
	}
	.table-container table {
		table-layout: fixed;
		width: 100%;
		border-collapse: collapse;
	}
	.table-container table:focus-visible {
		outline: none;
	}
	tbody {
		user-select: none;
	}
	tbody tr {
		cursor: pointer;
	}
	th {
		position: sticky;
		top: 0;
		background-color: white;
		text-align: left;
		font-weight: 600;
		font-size: 0.8rem;
		color: rgba(0, 0, 0, 0.6);
		border-bottom: 1px solid #dcdcdc;
		border-right: 1px solid #e5e5e5;
		/* the sort button carries the padding, so the whole header is the
		   click target rather than just its words */
		padding: 0;
	}
	.sort-btn {
		display: flex;
		align-items: center;
		/* the arrow rides the cell's right edge, clear of the label */
		justify-content: space-between;
		gap: 4px;
		width: 100%;
		padding: 4px 8px;
		border: none;
		background-color: transparent;
		font: inherit;
		color: inherit;
		text-align: left;
		cursor: pointer;
	}
	.sort-btn:hover {
		background-color: #f2f2f2;
	}
	/* the label and whatever hangs off it travel together, so the arrow keeps
	   the cell's right edge */
	.sort-label {
		display: flex;
		align-items: center;
		gap: 5px;
	}
	/* the has-a-tooltip mark: drawn rather than set, so the ring stays round
	   and the stem square at a size this small */
	.col-info {
		flex: none;
		display: flex;
		width: 15px;
		height: 15px;
		color: rgba(0, 0, 0, 0.4);
		cursor: help;
	}
	.col-info:hover {
		color: rgba(0, 0, 0, 0.65);
	}
	.col-info svg {
		width: 100%;
		height: 100%;
	}
	/* cut from a box rather than set as a glyph: the edges stay straight and
	   the point sharp at this size, which ▴/▾ soften into a blur */
	.sort-arrow {
		flex: none;
		width: 9px;
		height: 6px;
		background-color: black;
		clip-path: polygon(50% 0, 100% 100%, 0 100%);
	}
	.sort-arrow.descending {
		clip-path: polygon(0 0, 100% 0, 50% 100%);
	}
	th:last-child {
		border-right: none;
	}
	/* room for the label, the note beside it and the sort arrow */
	.col-order {
		width: 92px;
	}
	/* the grip leads the row, in the table's own left margin clear of every
	   column: it acts on the whole row, and the drag never crosses content */
	td.col-order {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.grip {
		flex: none;
		width: 6px;
		height: 10px;
		fill: #9b9b9b;
	}
	tbody tr:hover .grip {
		fill: #6b6b6b;
	}
	.col-type {
		width: 86px;
	}
	.col-due {
		width: 100px;
	}
	.col-reps {
		width: 60px;
	}
	.col-state {
		width: 95px;
	}
	.empty-cell {
		color: #999;
	}
	td {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		padding: 3px 8px;
		font-size: 0.875rem;
		color: #333;
		border-right: 1px solid #ececec;
		border-bottom: 1px solid #ececec;
	}
	/* the select is the cell: it fills the padding out to the borders, so the
	   box it becomes on hover is the whole white cell. Until then it reads as
	   the plain cell text it replaces — the border is already there, colourless,
	   and the arrow's room already reserved, so nothing shifts when it appears */
	.type-cell {
		padding: 0;
	}
	.type-select {
		display: block;
		width: 100%;
		appearance: none;
		border: 1px solid transparent;
		border-radius: 0;
		/* 2px + the border matches the 3px other cells pad with, so a row is
		   no taller for holding a dropdown */
		padding: 2px 20px 2px 8px;
		background-color: transparent;
		background-repeat: no-repeat;
		background-position: right 6px center;
		background-size: 8px 5px;
		font: inherit;
		color: inherit;
		cursor: pointer;
	}
	/* pointing at the cell, not the click's leftover focus, is what raises the
	   box — so it does not linger on the row last changed */
	.type-select:hover {
		border-color: black;
		background-color: white;
		background-image: url("data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath d='M0 0h10L5 6z' fill='black'/%3E%3C/svg%3E");
	}
	/* the list is down: the cell stays the box it was opened as, even with the
	   pointer away on the options. Its own rule — an :open a browser does not
	   know must not take the hover styling down with it */
	.type-select:open {
		border-color: black;
		background-color: white;
		background-image: url("data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath d='M0 0h10L5 6z' fill='black'/%3E%3C/svg%3E");
	}
	td:last-child {
		border-right: none;
	}
	tbody tr:nth-child(even) td {
		background-color: #f4f4f4;
	}
	tbody tr:hover td {
		background-color: #ececec;
	}
	/* one blue for the whole selection: the first row picked used to keep a
	   stronger fill than the ones added after it, which read as a difference
	   in kind rather than in order */
	tbody tr.multi-selected td {
		background-color: var(--accent-subtle-strong);
	}
	tbody tr.active td {
		background-color: var(--accent-subtle-strong);
	}
	.board-only {
		color: rgba(0, 0, 0, 0.45);
		font-style: italic;
	}
	.selected-card-container {
		flex-grow: 1;
		min-width: 0;
		height: 100%;
		display: flex;
		flex-direction: column;
	}
	/* sits bottom-right under the card it acts on, on the card's own width so
	   the buttons stay flush with its right edge */
	/* Show in the middle, under the card as in study; the rest at the end */
	.card-toolbar {
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: end;
		width: 100%;
		max-width: var(--flashcard-width);
		height: var(--browse-toolbar);
		margin: 8px auto var(--card-air) auto;
	}
	.show-btn {
		grid-column: 2;
	}
	.toolbar-end {
		grid-column: 3;
		justify-self: end;
		display: flex;
		gap: 8px;
	}
	/* the eye shows which way it is set */
	.back-toggle {
		display: flex;
		gap: 5px;
		align-items: center;
		justify-content: center;
	}
	/* As study has it: the card fills the pane's height, --card-air above it
	   and under its toolbar, and a lone board takes what that leaves after
	   the card's furniture (study's, less the grade row, its rims 14px deeper)
	   up to the card's width. The card grows into the pane to its toolbar
	   whatever the board left, so only the board's size rests on the sum. */
	.preview-stack[hidden] {
		display: none;
	}
	.preview-stack {
		--browse-toolbar: 38px;
		min-height: 100%;
		display: flex;
		flex-direction: column;
	}
	.preview-stack > :global(.flashcard) {
		flex-grow: 1;
		margin-top: var(--card-air);
		margin-bottom: 0;
		--board-height-budget: calc(
			var(--study-chrome, 110px) + 2 * var(--card-air) + 8px + var(--browse-toolbar)
				+ var(--card-furniture) - var(--grade-row) + 14px
		);
	}
	/* same inner inset as the add-cards page, whose editor this hosts */
	.card-edit {
		width: 100%;
		max-width: var(--flashcard-width);
		margin: 16px auto 0 auto;
	}
	/* study's type row, above the editor */
	.edit-type-row {
		display: flex;
		align-items: center;
		gap: 12px;
		margin-bottom: 6px;
		font-size: 0.85rem;
		color: rgba(0, 0, 0, 0.6);
	}
	/* --- the rows of the decks inside --- */
	/* a band between the card rows, greyer than the zebra so it reads as
	   structure rather than another card (the selector out-weighs the zebra
	   and hover rules, which would otherwise repaint it as a card row) */
	tbody tr.subdeck-row td,
	tbody tr.subdeck-row:hover td {
		background-color: #e9e9e9;
		border-right: none;
		padding: 0;
		cursor: default;
	}
	.subdeck-head {
		display: flex;
		align-items: center;
	}
	.subdeck-toggle {
		display: flex;
		align-items: center;
		gap: 8px;
		flex: 1;
		padding: 4px 8px;
		border: none;
		background: none;
		font-size: 0.8rem;
		font-weight: 600;
		color: rgba(0, 0, 0, 0.65);
		cursor: pointer;
	}
	/* the sort arrow's cut, turned to point along the closed/open states */
	/* The triangle is clipped out of a SQUARE box: a 6x9 box turned 90deg is
	   9 wide, which overflowed the cell and lost its point. A square keeps
	   the same footprint whichever way it points. */
	.collapse-arrow {
		flex: none;
		width: 9px;
		height: 9px;
		background-color: rgba(0, 0, 0, 0.55);
		clip-path: polygon(17% 0, 83% 50%, 17% 100%);
		transform: rotate(90deg);
	}
	.collapse-arrow.collapsed {
		transform: none;
	}
	/* --- reordering --- */
	/* What a card row is painted while a drag is in flight. These out-weigh
	   the zebra, the hover and the selection rules all at once, so the whole
	   set has to be restated here — but only for CARD rows: the subdeck
	   bands keep their own colours, which is what the :not()s are for (they also lift these above the plain hover rule,
	   so hovering paints nothing while the pointer is in a gesture).
	   No stripes: the stripe belongs to a row's PLACE, so a row re-slotting
	   took its new grey while it was still sliding out of the old one. */
	.reordering tbody tr:not(.subdeck-row) td {
		background-color: transparent;
	}
	.reordering tbody tr.multi-selected:not(.subdeck-row) td {
		background-color: var(--accent-subtle-strong);
	}
	.reordering tbody tr.active:not(.subdeck-row) td {
		background-color: var(--accent-subtle-strong);
	}
	.reordering tbody tr:hover .grip {
		fill: #9b9b9b;
	}
	.order-handle {
		cursor: grab;
	}
	.order-handle:hover .grip {
		fill: #333;
	}
	/* everything grabs while a drag is in flight — the rows' own pointer
	   cursors would otherwise flicker through under the ghost */
	.browse-container.reordering,
	.browse-container.reordering * {
		cursor: grabbing;
	}
	/* the slot the cards would drop into: a gap the size of the load being
	   carried, in the table's own ground so it reads as a hole rather than
	   another row (the selector out-weighs the zebra, selection and hover
	   repaints, which would otherwise tint it) */
	tbody tr.placeholder-row td,
	tbody tr.placeholder-row:hover td {
		background-color: transparent;
		border-right: none;
		border-bottom: none;
		padding: 0;
	}
	/* a collapsed subdeck can't show the placeholder between its rows, so the
	   header keeps the accent rule as its drop cue */
	tr.subdeck-row.drop-into td {
		box-shadow: inset 0 -2px 0 var(--accent);
	}
	/* the dragged cards, riding the cursor as a chip */
	.drag-ghost {
		position: fixed;
		z-index: 20;
		pointer-events: none;
		max-width: 260px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		padding: 3px 10px;
		background-color: white;
		border: 1px solid #ccc;
		box-shadow: rgba(0, 0, 0, 0.2) 0 2px 8px;
		font-size: 0.875rem;
		color: #333;
		opacity: 0.85;
	}
	.order-input {
		width: 100%;
		box-sizing: border-box;
		margin: 0;
		padding: 0 2px;
		border: 1px solid var(--accent);
		border-radius: 0;
		font: inherit;
	}
	.order-input:focus {
		outline: none;
	}
	.context-menu {
		position: fixed;
		z-index: 10;
	}
</style>
