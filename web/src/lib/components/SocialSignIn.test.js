import { describe, it, expect, vi, afterEach } from "vitest"
import { mount, unmount } from "svelte"

const page = vi.hoisted(() => ({ data: {} }));
const signIn = vi.hoisted(() => ({ social: vi.fn(async () => ({})), oauth2: vi.fn(async () => ({})) }));
vi.mock("$app/state", () => ({ page }));
vi.mock("$lib/auth-client.js", () => ({ authClient: { signIn } }));
const { default: SocialSignIn } = await import("./SocialSignIn.svelte");

let component;
const render = googleSignIn => {
	page.data = { googleSignIn };
	component = mount(SocialSignIn, { target: document.body, props: { verb: "Log in" } });
	return [...document.body.querySelectorAll("button")];
}
afterEach(() => {
	unmount(component);
	document.body.innerHTML = "";
});

describe("the sign-in buttons", () => {
	it("offer Google wide and Lichess beside it when Google sign-in is set up", () => {
		const [google, lichess, chesscom] = render(true);
		expect(google.textContent.trim()).toBe("Log in with Google");
		expect(google.className).toContain("wide-btn");
		expect(lichess.getAttribute("aria-label")).toBe("Log in with Lichess");
		expect(chesscom.disabled).toBe(true);
	});

	it("leave Google out until it is set up, with Lichess the wide button", () => {
		const buttons = render(false);
		expect(document.body.textContent).not.toContain("Google");
		expect(buttons).toHaveLength(2);
		expect(buttons[0].textContent.trim()).toBe("Log in with Lichess");
		expect(buttons[0].className).toContain("wide-btn");
		buttons[0].click();
		expect(signIn.oauth2).toHaveBeenCalledWith({ providerId: "lichess", callbackURL: "/my-flashcards" });
	});
});
