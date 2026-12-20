// Zen mode: studying with the page's two bars out of the way — the site
// heading (StandardLayout) and the deck's breadcrumbs and tabs (the deck
// layout). They sit ABOVE the study page in the layout tree, so a context
// can't reach them; this module state can, and both layouts read it directly.
//
// `on` is the mode, kept in this browser until z, Escape or the button
// turns it off: across tabs, decks and reloads. `studying` says a study page
// is mounted. The bars hide only when both hold,
// so zen never leaks into Cards, Add cards or the deck list. `peeking` is the
// hover reveal: the pointer at the top of the window brings the bars back
// while it stays there, which is what keeps the mode from feeling like a trap.
// `choosing` is the deck switcher's menu open in the deck's bar: the bars
// stay until it is closed or a deck is chosen. `holding` is the moment after
// a deck is chosen there (holdBars).
export const zen = $state({ on: false, studying: false, peeking: false, choosing: false, holding: false, floating: false });

// zen is in force on this page: the two top bars leave the flow, so the card
// rises into the room they were holding
export const zenActive = () => zen.on && zen.studying;

// ...and the peek puts them straight back, in the flow, so what returns is the
// ordinary layout — the card sits below them at its usual distance rather than
// under a floating copy of the chrome
export const zenHidden = () => zenActive() && !zen.peeking && !zen.choosing && !zen.holding;

export const zenFloating = () => zen.floating && zenActive() && !zenHidden();

export const zenOutOfFlow = () => zenHidden() || zenFloating();

const ZEN_KEY = "chesscards:zen";

// a study page starting up: the mode as it was last left in this browser,
// which another tab may have changed since
export const restoreZen = () => {
	try { zen.on = localStorage.getItem(ZEN_KEY) === "on"; } catch {}
	zen.peeking = false;
	zen.choosing = false;
};

export const setZen = value => {
	zen.on = value;
	zen.floating = false;
	if (!value) zen.peeking = false;
	try { localStorage.setItem(ZEN_KEY, value ? "on" : "off"); } catch {}
}

// The bars come back while the pointer is at the top of the window, which
// is what keeps a chromeless page from being a trap. Two thresholds, not
// one: they slide in at the very edge but only leave once the pointer is
// clear of where they now sit, or a bar would vanish from under a cursor
// on its way to a tab.
const PEEK_IN = 30;
const PEEK_OUT = 150;
let pointerY = null;
export const peekAt = y => {
	pointerY = y;
	if (!zenActive()) return;
	if (y <= PEEK_IN) {
		if (zenHidden()) zen.floating = window.scrollY > 0;
		zen.peeking = true;
	}
	else if (y > PEEK_OUT) zen.peeking = false;
}

// A deck chosen in the bars: they stay a moment rather than vanishing under
// the click, the idle delay a video player gives its controls, and then the
// pointer decides as it would have, from where it last was.
const HOLD_MS = 1000;
let holdTimer;
export const holdBars = () => {
	if (!zenActive()) return;
	clearTimeout(holdTimer);
	zen.holding = true;
	holdTimer = setTimeout(() => {
		zen.holding = false;
		if (pointerY != null) zen.peeking = pointerY <= PEEK_OUT;
	}, HOLD_MS);
}
