import { supportEmail } from "$lib/server/mail.js"

export const load = () => ({
	pageTitle: "Privacy",
	supportEmail: supportEmail()
});
