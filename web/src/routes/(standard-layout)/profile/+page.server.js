import { fail } from "@sveltejs/kit"
import { pool } from "$lib/server/pool.js"
import { getUserSettings, saveUserSetting, overwriteEverywhere } from "$lib/server/decks.js"
import { settingActions } from "$lib/server/deck-settings.js"
import { cleanName } from "$lib/display-name.js"
import { PIECE_SETS, BOARD_THEMES, BORDER_TYPES, ANIMATION_DURATIONS, COORDINATE_STYLES, HIGHLIGHT_STYLES } from "$lib/board-prefs.js"
import { DEFAULT_ROLLOVER_HOUR } from "$lib/rollover.js"
import { storedParameters } from "$lib/server/fsrs-optimizer.js"

export const load = async ({ locals }) => ({
	pageTitle: "Settings",
	rolloverHour: locals.user?.rolloverHour ?? DEFAULT_ROLLOVER_HOUR,
	deckSettings: await getUserSettings(locals.userId),
	fsrsParameters: await storedParameters(locals.userId),
	hasPublished: locals.userId
		? (await pool.query("select 1 from marketplace_decks where user_id = $1 limit 1", [locals.userId])).rowCount > 0
		: false
});

export const actions = {
	name: async ({ request, locals }) => {
		const data = await request.formData();
		const displayName = cleanName(data.get("display-name"));
		if (!displayName) return fail(400, { errors: ["A display name is required"], failed: "name" });
		try {
			await pool.query('update "user" set name = $1 where id = $2', [displayName, locals.userId]);
		} catch (err) {
			// user_name_key: someone has the name already, in whatever case
			if (err.code === "23505") return fail(409, { errors: ["That name is taken"], failed: "name" });
			throw err;
		}
		return { saved: "name" };
	},
	// board preferences save on every change (no explicit save button)
	board: async ({ request, locals }) => {
		const data = await request.formData();
		const pieceSet = data.get("piece-set");
		const boardTheme = data.get("board-theme");
		const borderType = data.get("border-type");
		const coordinates = data.get("coordinates");
		const highlight = data.get("highlight");
		const animationDuration = Number(data.get("animation-duration"));

		if (
			!PIECE_SETS.includes(pieceSet)
			|| !BOARD_THEMES.includes(boardTheme)
			|| !BORDER_TYPES.includes(borderType)
			|| !COORDINATE_STYLES.includes(coordinates)
			|| !HIGHLIGHT_STYLES.includes(highlight)
			|| !ANIMATION_DURATIONS.includes(animationDuration)
		) {
			return fail(400, { failed: "board", errors: ["Invalid board settings"] });
		}

		await pool.query(
			`update "user"
			 set "pieceSet" = $1, "boardTheme" = $2, "borderType" = $3,
			     "showCoordinates" = $4, "animationDuration" = $5, "highlightEveryMove" = $7,
			     "contrastCoordinates" = $8, "highlightLastMove" = $9
			 where id = $6`,
			[pieceSet, boardTheme, borderType, coordinates !== "hide", animationDuration, locals.userId, highlight === "every",
			 coordinates === "contrast", highlight !== "never"]
		);

		return { saved: "board" };
	},
	// the hour a study day begins; saves on change like the board preferences
	rollover: async ({ request, locals }) => {
		const data = await request.formData();
		const typed = data.get("rollover-hour")?.toString().trim() ?? "";
		const rolloverHour = Number(typed);
		if (!/^\d{1,2}$/.test(typed) || rolloverHour > 23) {
			return fail(400, { failed: "rollover", errors: ["A whole number of hours from 0 to 23"] });
		}
		await pool.query('update "user" set "rolloverHour" = $1 where id = $2', [rolloverHour, locals.userId]);
		return { saved: "rollover" };
	},
	// what new decks start with, and Overwrite in all decks
	...settingActions(
		({ locals }, name, value) => saveUserSetting(locals.userId, name, value),
		({ locals }, names) => overwriteEverywhere(locals.userId, names)
	)
}
