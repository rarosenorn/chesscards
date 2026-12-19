import { SvelteMap } from "svelte/reactivity"

const CARD_TYPES = ["basic", "tactic", "article"];
const open = new Map();

const freshSession = (frontDoc = null, backDoc = null) => ({
	boardUi: { editingIds: new Set(), editorStates: {}, applyEditors: {}, invalidBoards: {} },
	frontDoc,
	backDoc
});

const readStored = key => {
	try {
		const stored = JSON.parse(localStorage.getItem(key));
		return stored && typeof stored.edits === "object" && stored.edits ? stored : null;
	} catch {
		return null;
	}
}

export const cardEdits = (place, deckId) => {
	const key = `chesscards:card-edits:${place}:${deckId}`;
	if (open.has(key)) return open.get(key);

	const edits = new SvelteMap();
	let last = $state(null);

	const save = () => {
		try {
			if (edits.size === 0) localStorage.removeItem(key);
			else localStorage.setItem(key, JSON.stringify({
				last,
				edits: Object.fromEntries([...edits].map(([cardId, edit]) =>
					[cardId, { cardType: edit.cardType, front: edit.session.frontDoc, back: edit.session.backDoc }]))
			}));
		} catch {
			// the edit stays open in this visit, only its copy in the browser is lost
		}
	}

	const makeEdit = (cardType, session) => {
		let type = $state(cardType);
		return {
			session,
			get cardType() { return type },
			set cardType(value) { type = value; save(); }
		};
	}

	const stored = readStored(key);
	for (const [cardId, edit] of Object.entries(stored?.edits ?? {})) {
		if (!CARD_TYPES.includes(edit?.cardType)) continue;
		edits.set(cardId, makeEdit(edit.cardType, freshSession(edit.front ?? null, edit.back ?? null)));
	}
	if (edits.has(stored?.last)) last = stored.last;

	const end = cardId => {
		edits.delete(cardId);
		if (last === cardId) last = null;
	}

	const api = {
		get last() { return last },
		get: cardId => edits.get(cardId) ?? null,
		start: card => {
			const edit = makeEdit(card.card_type, freshSession());
			edits.set(card.id, edit);
			last = card.id;
			save();
			return edit;
		},
		changed: cardId => {
			if (!edits.has(cardId)) return;
			last = cardId;
			save();
		},
		end: cardIds => {
			for (const cardId of [cardIds].flat()) end(cardId);
			save();
		},
		keepOnly: cardIds => {
			const kept = new Set(cardIds);
			const gone = [...edits.keys()].filter(cardId => !kept.has(cardId));
			if (gone.length === 0) return;
			gone.forEach(end);
			save();
		}
	};
	open.set(key, api);
	return api;
}
