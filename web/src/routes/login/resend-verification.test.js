// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest"
import { mount, unmount, flushSync } from "svelte"

vi.mock("$app/state", () => ({ page: { url: new URL("http://localhost/login") } }));
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
const sendVerificationEmail = vi.hoisted(() => vi.fn());
vi.mock("$lib/auth-client.js", () => ({
	authClient: { signIn: { email: async () => ({ error: { status: 403 } }) }, sendVerificationEmail },
	isUnreachable: () => false
}));
const { default: Page } = await import("./+page.svelte");

describe("Resend verification email", () => {
	it("says it was sent only when it was", async () => {
		const app = mount(Page, { target: document.body });
		flushSync();
		document.querySelector("form").dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));
		await vi.waitFor(() => expect(document.querySelector(".unverified button")).not.toBeNull());
		const said = () => document.querySelector(".errors")?.textContent;
		sendVerificationEmail.mockResolvedValueOnce({ error: { status: 429, message: "Too many requests. Please try again later." } });
		document.querySelector(".unverified button").click();
		await vi.waitFor(() => expect(said()).toContain("Too many requests"));
		sendVerificationEmail.mockResolvedValueOnce({ error: null });
		document.querySelector(".unverified button").click();
		await vi.waitFor(() => expect(said()).toContain("Verification email sent"));
		await unmount(app);
	});
});
