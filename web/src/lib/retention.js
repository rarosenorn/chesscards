import { fsrs, createEmptyCard, Rating } from "ts-fsrs"

// Desired retention: the chance of recalling a card that FSRS aims for when it
// comes back (Anki's "desired retention"). The user types it in Settings, and
// a deck can have its own, in percents to one decimal, as a whole percent
// moves every interval a lot up here; any is allowed but 0 and 100, which FSRS
// cannot schedule for.
// 92.5% by default rather than FSRS's 90%: a half-remembered opening line is a
// lost game, so recall is worth some extra reviews, but 95% shortened every
// interval to 0.4 of 90%'s.
const DEFAULT_RETENTION = 0.925;

// "92.5" -> 0.925, "92" -> 0.92; null for anything but a percent from 0.1 to
// 99.9 in tenths
const retentionFromPercent = value => {
	const text = String(value ?? "").trim();
	if (!/^\d+(\.\d+)?$/.test(text)) return null;
	const tenths = Number(text) * 10;
	const whole = Math.round(tenths);
	return Math.abs(tenths - whole) < 1e-9 && whole >= 1 && whole <= 999 ? whole / 1000 : null;
};

// 0.925 -> "92.5", 0.93 -> "93.0": always the one decimal it is typed in
const percentText = retention => (retention * 100).toFixed(1);

// The waits a new card goes through when every answer is Good, at this
// retention, with these FSRS weights (the user's fitted ones, or FSRS's own
// when null): the learning step, then each interval, up to ten of them or the
// first past five years. No fuzz, so it is the schedule itself.
const FAR = 5 * 365 * 24 * 3600 * 1000;
const goodIntervals = (retention, weights = null, count = 10) => {
	const scheduler = fsrs({ ...(weights ? { w: weights } : {}), enable_fuzz: false, request_retention: retention });
	let at = new Date(Date.UTC(2026, 0, 1));
	let card = createEmptyCard(at);
	const waits = [];
	while (waits.length < count && !(waits.at(-1) > FAR)) {
		card = scheduler.next(card, at, Rating.Good).card;
		waits.push(card.due.getTime() - at.getTime());
		at = card.due;
	}
	return waits;
};

// 600000 -> "10 minutes", 3 days -> "3 days", 70 days -> "2.3 months", 600
// days -> "1.6 years"
const waitText = ms => {
	const said = (count, unit) => `${count} ${unit}${count === 1 ? "" : "s"}`;
	const tenths = value => Math.round(value * 10) / 10;
	const minutes = Math.round(ms / 60000), hours = Math.round(ms / 3600000), days = ms / 86400000;
	if (minutes < 60) return said(minutes, "minute");
	if (hours < 24) return said(hours, "hour");
	if (days < 30) return said(Math.round(days), "day");
	if (days < 365) return said(tenths(days / 30.4), "month");
	return said(tenths(days / 365), "year");
};

export { DEFAULT_RETENTION, retentionFromPercent, percentText, goodIntervals, waitText }
