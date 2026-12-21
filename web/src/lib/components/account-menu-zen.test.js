import { describe, it, expect, vi } from "vitest"
import { mount, unmount, tick } from "svelte"
import { zen, zenHidden, peekAt } from "$lib/zen-state.svelte.js"

vi.mock("$app/navigation", () => ({ goto: vi.fn(), afterNavigate: () => {} }));
vi.mock("$lib/auth-client.js", () => ({ authClient: {} }));
const { default: AccountMenu } = await import("./AccountMenu.svelte");

describe("the account menu in zen mode", () => {
	it("keeps the bars while it is open, wherever the pointer goes, and lets them go when it shuts", async () => {
		Object.assign(zen, { on: true, studying: true, peeking: false, choosing: false, holding: false });
		const target = document.createElement("div");
		document.body.append(target);
		const app = mount(AccountMenu, { target, props: { email: "me@example.com" } });
		peekAt(10);
		target.querySelector(".account-toggle").click();
		await tick();
		peekAt(600);
		expect(zenHidden()).toBe(false);
		window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
		await tick();
		expect(zenHidden()).toBe(true);
		unmount(app);
		target.remove();
	})
})
