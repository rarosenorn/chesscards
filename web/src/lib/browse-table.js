// How wide Browse's card list is, in px, as its divider leaves it. The
// narrowest still has room for a few words of the front beside the other
// columns; the widest is what leaves the preview PREVIEW_MIN.
const TABLE_DEFAULT = 680;
const TABLE_MIN = 480;
const TABLE_MAX = 4000;
const PREVIEW_MIN = 420;

const fitTable = (width, room = Infinity) =>
	Math.round(Math.max(TABLE_MIN, Math.min(width, room - PREVIEW_MIN, TABLE_MAX)));

export { TABLE_DEFAULT, TABLE_MIN, PREVIEW_MIN, fitTable }
