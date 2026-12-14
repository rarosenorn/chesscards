import * as marketplace from "$lib/server/marketplace.js"

export const load = async ({ locals }) => ({
	sales: await marketplace.getAuthorSales(locals.userId)
})
