import { fsrs, createEmptyCard, Rating } from "ts-fsrs"

// Desired retention: the chance of recalling a card that FSRS aims for when it
// comes back (Anki's "desired retention"). The user types it in Settings, and
// a deck can have its own, in whole percents; any is allowed but 0 and 100,
// which FSRS cannot schedule for.
// 95% by default rather than FSRS's 90%: a half-remembered opening line is a
// lost game, so recall is worth the extra reviews (about 1.5-2x).
const DEFAULT_RETENTION = 0.95;

// "92" -> 0.92; null for anything but a whole percent from 1 to 99
const retentionFromPercent = value => {
	const percent = Number(value);
	return value !== "" && value != null && Number.isInteger(percent) && percent >= 1 && percent <= 99 ? percent / 100 : null;
};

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

// 600000 -> "10m", 3 days -> "3d", 70 days -> "2mo", 600 days -> "1.6y"
const shortWait = ms => {
	const minutes = ms / 60000, days = minutes / 1440;
	if (days < 1) return minutes < 60 ? `${Math.round(minutes)}m` : `${Math.round(minutes / 60)}h`;
	if (days < 30) return `${Math.round(days)}d`;
	if (days < 365) return `${Math.round(days / 30.4)}mo`;
	return `${Math.round(days / 365 * 10) / 10}y`;
};

export { DEFAULT_RETENTION, retentionFromPercent, goodIntervals, shortWait }
