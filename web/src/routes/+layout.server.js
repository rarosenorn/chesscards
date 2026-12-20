import { PIECE_SETS, DEFAULT_BOARD_PREFS } from "$lib/board-prefs.js"

const load = async ({ locals }) => {
	// filled by hooks.server.js from the better-auth session; the board
	// preferences live on the user row as additional fields
	const user = locals.user;
	if (!user) return;

	return {
		user: {
			email: user.email,
			isAdmin: locals.isAdmin,
			displayName: user.name
		},
		twoFactor: {
			required: user.isAdmin,
			enabled: user.twoFactorEnabled,
			verified: locals.twoFactorVerified
		},
		boardPrefs: {
			pieceSet: PIECE_SETS.includes(user.pieceSet) ? user.pieceSet : DEFAULT_BOARD_PREFS.pieceSet,
			boardTheme: user.boardTheme,
			borderType: user.borderType,
			showCoordinates: user.showCoordinates,
			highlightEveryMove: user.highlightEveryMove,
			animationDuration: user.animationDuration
		},
		// the hour a study day begins; the zone it is read in is the browser's
		rolloverHour: user.rolloverHour
	}
}


export { load }
