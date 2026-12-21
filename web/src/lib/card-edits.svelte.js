import { SvelteMap } from "svelte/reactivity"
import { normalizeBoard, boardForJson } from "$lib/card-utils.js"

const CARD_TYPES = ["basic", "tactic", "article"];
const open = new Map();

const freshSession = (frontDoc = null, backDoc = null) => ({
	boardUi: { editingIds: new Set(), editorStates: {}, applyEditors: {}, invalidBoards: {} },
	frontDoc,
	backDoc
});

const isDoc = doc => doc === null || (typeof doc === "object" && doc.type === "doc" && Array.isArray(doc.content ?? []));

const storage = {
	get: key => {
		try {
			return localStorage.getItem(key);
		} catch {
			return null;
		}
	},
	set: (key, value) => {
		try {
			localStorage.setItem(key, value);
		} catch {
			// the edit stays open in this visit, only its copy in the browser is lost
		}
	},
	remove: key => {
		try {
			localStorage.removeItem(key);
		} catch {
			// see set
		}
	},
	keysUnder: prefix => {
		try {
			return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
				.filter(key => key?.startsWith(prefix));
		} catch {
			return [];
		}
	}
}

const parse = value => {
	try {
		const edit = JSON.parse(value);
		const front = edit?.front ?? null, back = edit?.back ?? null;
		return CARD_TYPES.includes(edit?.cardType) && isDoc(front) && isDoc(back) ? { cardType: edit.cardType, front, back } : null;
	} catch {
		return null;
	}
}

export const cardEdits = (place, deckId) => {
	const lastKey = `chesscards:card-edits:${place}:${deckId}`;
	if (open.has(lastKey)) return open.get(lastKey);
	const keyOf = cardId => `${lastKey}:${cardId}`;

	const edits = new SvelteMap();
	let last = $state(null);

	const store = cardId => {
		const edit = edits.get(cardId);
		if (edit) storage.set(keyOf(cardId), JSON.stringify({ cardType: edit.cardType, front: edit.session.frontDoc, back: edit.session.backDoc }));
		else storage.remove(keyOf(cardId));
		if (last) storage.set(lastKey, last);
		else storage.remove(lastKey);
	}

	const makeEdit = (cardId, cardType, session) => {
		let type = $state(cardType);
		return {
			session,
			get cardType() { return type },
			set cardType(value) { type = value; store(cardId); }
		};
	}

	for (const key of storage.keysUnder(`${lastKey}:`)) {
		const cardId = key.slice(lastKey.length + 1);
		const edit = parse(storage.get(key));
		if (edit) edits.set(cardId, makeEdit(cardId, edit.cardType, freshSession(edit.front, edit.back)));
		else storage.remove(key);
	}
	const storedLast = storage.get(lastKey);
	if (edits.has(storedLast)) last = storedLast;

	const end = cardId => {
		edits.delete(cardId);
		if (last === cardId) last = null;
		store(cardId);
	}

	const api = {
		get last() { return last },
		get: cardId => edits.get(cardId) ?? null,
		start: card => {
			const edit = makeEdit(card.id, card.card_type, freshSession());
			edits.set(card.id, edit);
			last = card.id;
			store(card.id);
			return edit;
		},
		changed: cardId => {
			if (!edits.has(cardId)) return;
			last = cardId;
			store(cardId);
		},
		end: cardIds => [cardIds].flat().forEach(end),
		keepOnly: cardIds => {
			const kept = new Set(cardIds);
			[...edits.keys()].filter(cardId => !kept.has(cardId)).forEach(end);
		}
	};
	open.set(lastKey, api);
	return api;
}

// compared as they are stored (an empty layer left out or not), key order aside
const sameBoard = (a, b) => {
	const stored = board => JSON.stringify(boardForJson(normalizeBoard(board)), (key, part) => part && typeof part === "object" && !Array.isArray(part)
		? Object.fromEntries(Object.entries(part).sort(([x], [y]) => x < y ? -1 : x > y ? 1 : 0))
		: part);
	return stored(a) === stored(b);
};

// A saved side, with each board that is as it was before the save given back
// as the very object it was: the card's board stays where it was left (the
// moves stepped, played or solved), as a board given a new object starts
// over. Boards are matched by their order on the side, the number the text
// calls them by, so text put in or taken out around them changes nothing.
export const keepUnchangedBoards = (before, saved) => {
	const was = (before ?? []).filter(block => block.type === "chessboards").flatMap(block => block.content);
	let at = 0;
	return saved.map(block => block.type !== "chessboards" ? block : {
		...block,
		content: block.content.map(board => {
			const old = was[at++];
			return old && sameBoard(old, board) ? old : board;
		})
	});
};
