import { createAuthClient } from "better-auth/svelte"
import { genericOAuthClient, twoFactorClient } from "better-auth/client/plugins"

// An unreachable server is an answer like any other refusal: thrown, it would
// leave a form waiting for good with nothing said.
const UNREACHABLE = "UNREACHABLE";
const reach = async (...request) => {
	try {
		return await fetch(...request);
	} catch {
		return Response.json(
			{ code: UNREACHABLE, message: "Could not reach the server. Check your connection and try again." },
			{ status: 503 }
		);
	}
}

// talks to the better-auth endpoints mounted in hooks.server.js;
// genericOAuthClient adds signIn.oauth2 for the lichess provider
export const authClient = createAuthClient({
	fetchOptions: { customFetchImpl: reach },
	plugins: [genericOAuthClient(), twoFactorClient()]
});

export const isUnreachable = error => error?.code === UNREACHABLE;
