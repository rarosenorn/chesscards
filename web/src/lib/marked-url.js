import { page, navigating } from "$app/state"

export const markedUrl = isOurs => {
	const to = navigating.to?.url;
	return to && isOurs(to) ? to : page.url;
}
