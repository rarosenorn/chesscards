import { env } from "$env/dynamic/private"

const load = async ({ locals }) => {
	// filled by hooks.server.js from the better-auth session; the board
	// preferences live on the user row as additional fields
	const user = locals.user;
	const googleSignIn = Boolean(env.GOOGLE_CLIENT_ID);
	if (!user) return { googleSignIn };

	return {
		googleSignIn,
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
			pieceSet: user.pieceSet,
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
