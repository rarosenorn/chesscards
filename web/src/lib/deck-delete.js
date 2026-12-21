import { typedConfirmModal } from "$lib/modals.svelte.js"

// Deleting a deck of the user's own, or removing a marketplace deck they
// took, is asked with the deck's name typed out: from its settings and from
// its menu in My flashcards alike, in the same words.
export const confirmDeckDelete = ({ name, taken, takenInside }) => typedConfirmModal(taken
	? {
		title: "Remove deck",
		message: `This removes "${name}" from your decks, and your progress on it. You can take it again from the marketplace.`,
		requiredText: name,
		confirmLabel: "Remove deck"
	}
	: {
		title: "Delete deck",
		message: `This permanently deletes "${name}", every deck and card inside it and their progress.`
			+ (takenInside ? " The marketplace decks inside it move to the top of your list." : ""),
		requiredText: name,
		confirmLabel: "Delete deck"
	});
