import { wikiSectionAt } from "./wiki-sections.js"

// What the browser's tab, bookmarks and search results call a page: the page
// first, as a tab cuts off the end, and the site last. The front page says
// what the site is. Each page's title is its own.
const SITE = "Chesscards";
const FRONT = "Chesscards: chess flashcards with spaced repetition";

const DECK = "/my-flashcards/[id=uuid]/";
const DECK_PAGES = {
	"study": "Study", "browse": "Browse", "deck": "Deck", "settings": "Settings", "statistics": "Statistics",
	"request-upload": "Request upload", "request-changes": "Request changes", "sample-cards": "Sample cards"
};
// those whose heading says less than a title must, or that have none
const PAGES = {
	"/login": "Log in",
	"/register": "Register",
	"/forgot-password": "Forgot password",
	"/reset-password": "Reset password",
	"/profile": "Account settings",
	"/author/sales": "Sales",
	"/author/payouts": "Payouts",
	"/payouts/confirm": "Confirm payout email"
};

const nameOf = ({ id, data }) => {
	if (id.startsWith(DECK)) {
		const tab = id.slice(DECK.length);
		// (the add-cards trials share the tab's name)
		const page = tab.startsWith("add-cards") ? "Add cards" : DECK_PAGES[tab];
		// a page asking for changes has the marketplace's deck, and the
		// user's own by name
		return [data.deckName ?? data.deck?.name, page].filter(Boolean).join(": ");
	}
	if (id.startsWith("/admin/")) return `Admin: ${data.pageTitle}`;
	return PAGES[id] ?? data.pageTitle;
}

const pageTitle = ({ route, data = {}, url, error = null, status = 200 }) => {
	if (error) return `${status === 404 ? "Page not found" : "Something went wrong"} - ${SITE}`;
	const id = (route ?? "").replace(/\/\([^)]+\)/g, "") || "/";
	if (id === "/") return FRONT;
	if (id === "/wiki") return `${wikiSectionAt(url).title} - ${SITE} wiki`;
	const name = nameOf({ id, data });
	return name ? `${name} - ${SITE}` : SITE;
}

export { pageTitle }
