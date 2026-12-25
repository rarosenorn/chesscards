import { PIECE_SETS, BOARD_THEMES, DEFAULT_BOARD_PREFS } from "$lib/board-prefs.js"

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
			boardTheme: BOARD_THEMES.includes(user.boardTheme) ? user.boardTheme : DEFAULT_BOARD_PREFS.boardTheme,
			borderType: user.borderType,
			showCoordinates: user.showCoordinates,
			contrastCoordinates: user.contrastCoordinates,
			highlightLastMove: user.highlightLastMove ?? true,
			highlightEveryMove: user.highlightEveryMove,
			animationDuration: user.animationDuration
		},
		// the hour a study day begins; the zone it is read in is the browser's
		rolloverHour: user.rolloverHour,
		browseTableWidth: user.browseTableWidth
	}
}


export { load }
