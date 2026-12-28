// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest"
import { mount, unmount, flushSync } from "svelte"

vi.mock("$app/state", () => ({ page: { url: new URL("http://localhost/login") } }));
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));

const OFFLINE = "Could not reach the server. Check your connection and try again.";
const pages = {
	"log in": () => import("../../routes/login/+page.svelte"),
	register: () => import("../../routes/register/+page.svelte"),
	"forgot password": () => import("../../routes/forgot-password/+page.svelte")
};

describe("with the server out of reach", () => {
	let app;
	beforeEach(() => vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed") })));
	afterEach(async () => {
		await unmount(app);
		document.body.replaceChildren();
		vi.unstubAllGlobals();
	});

	test.each(Object.keys(pages))("%s says so, and can be sent again", async name => {
		app = mount((await pages[name]()).default, { target: document.body });
		flushSync();
		for (const input of document.querySelectorAll("form input")) {
			input.value = input.type === "email" ? "someone@example.com" : "secret-word";
			input.dispatchEvent(new Event("input", { bubbles: true }));
		}
		document.querySelector("form").dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));
		await vi.waitFor(() => expect(document.querySelector(".errors")?.textContent).toContain(OFFLINE));
		expect(document.querySelector("form button.std-btn").disabled).toBe(false);
		expect(document.querySelector(".sent")).toBeNull();
	});
});
