import { describe, it, expect, vi, beforeEach } from "vitest"
import { mount, unmount, flushSync } from "svelte"

const nav = vi.hoisted(() => ({ goto: null }));
vi.mock("$app/navigation", () => ({ goto: (...args) => nav.goto(...args) }));
const auth = vi.hoisted(() => ({ signOut: null }));
vi.mock("$lib/auth-client.js", () => ({ authClient: { signOut: (...args) => auth.signOut(...args) } }));
const { default: AccountMenu } = await import("./AccountMenu.svelte");

const open = () => {
	const target = document.createElement("div");
	document.body.append(target);
	const app = mount(AccountMenu, { target });
	flushSync();
	const toggle = () => target.querySelector(".account-toggle");
	const menu = () => target.querySelector("[role=menu]");
	const click = el => { el.click(); flushSync(); };
	return { target, toggle, menu, click, close: () => { unmount(app); target.remove(); } };
}

describe("the account menu", () => {
	beforeEach(() => {
		nav.goto = vi.fn(async () => {});
		auth.signOut = vi.fn(async () => {});
	});

	it("opens on Account with Your marketplace decks, Settings and Log out", () => {
		const view = open();
		expect(view.menu()).toBeNull();
		view.click(view.toggle());
		expect(view.toggle().getAttribute("aria-expanded")).toBe("true");
		const items = [...view.menu().querySelectorAll("[role=menuitem]")];
		expect(items.map(item => item.textContent)).toEqual(["Your marketplace decks", "Settings", "Log out"]);
		expect(items[0].getAttribute("href")).toBe("/author");
		expect(items[1].getAttribute("href")).toBe("/profile");
		view.click(view.toggle());
		expect(view.menu()).toBeNull();
		view.close();
	});

	it("closes on a press outside it, but not on one inside it", () => {
		const view = open();
		view.click(view.toggle());
		view.menu().dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
		flushSync();
		expect(view.menu()).not.toBeNull();
		document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
		flushSync();
		expect(view.menu()).toBeNull();
		view.close();
	});

	it("closes on Escape, handing focus back to Account", () => {
		const view = open();
		view.click(view.toggle());
		view.menu().querySelector("a").focus();
		window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
		flushSync();
		expect(view.menu()).toBeNull();
		expect(document.activeElement).toBe(view.toggle());
		view.close();
	});

	it("closes when a page in it is chosen", () => {
		const view = open();
		view.click(view.toggle());
		const settings = view.menu().querySelectorAll("a")[1];
		settings.addEventListener("click", e => e.preventDefault());
		view.click(settings);
		expect(view.menu()).toBeNull();
		view.close();
	});

	it("logs out and goes to the login page", async () => {
		const view = open();
		view.click(view.toggle());
		view.click(view.menu().querySelector("button"));
		await vi.waitFor(() => expect(nav.goto).toHaveBeenCalledWith("/login", { invalidateAll: true }));
		expect(auth.signOut).toHaveBeenCalledOnce();
		expect(view.menu()).toBeNull();
		view.close();
	});
});
