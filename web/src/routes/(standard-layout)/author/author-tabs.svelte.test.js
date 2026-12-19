import { describe, it, expect, vi } from "vitest"
import { mount, unmount, flushSync, createRawSnippet } from "svelte"

const page = vi.hoisted(() => ({ current: null }));
const navigating = vi.hoisted(() => ({ current: null }));
vi.mock("$app/state", () => ({ get page() { return page.current }, get navigating() { return navigating.current } }));

const { default: Layout } = await import("./+layout@.svelte");

describe("the author dashboard's tabs", () => {
	it("Sales goes back to the period and deck last shown there, while the dashboard stays open", () => {
		const state = $state({ url: new URL("http://localhost/author"), data: { pageTitle: "Author dashboard" } });
		page.current = state;
		navigating.current = { to: null };
		const go = path => { page.current.url = new URL(`http://localhost${path}`); flushSync(); };
		const target = document.createElement("div");
		document.body.append(target);
		const children = createRawSnippet(() => ({ render: () => "<p></p>" }));
		let app = mount(Layout, { target, props: { children } });
		flushSync();
		const tab = name => [...target.querySelectorAll(".tabs a")].find(a => a.textContent === name);

		expect(tab("Sales").getAttribute("href")).toBe("/author/sales");
		go("/author/sales?from=2026-03-05&to=2026-04-06&deck=d");
		expect(tab("Sales").getAttribute("aria-current")).toBe("page");
		go("/author/payouts");
		expect(tab("Sales").getAttribute("href")).toBe("/author/sales?from=2026-03-05&to=2026-04-06&deck=d");
		expect(tab("Sales").getAttribute("aria-current")).toBe(null);
		expect(tab("Payouts").getAttribute("aria-current")).toBe("page");
		go("/author");
		expect(tab("Sales").getAttribute("href")).toBe("/author/sales?from=2026-03-05&to=2026-04-06&deck=d");
		go("/author/sales?range=year-to-date");
		go("/author");
		expect(tab("Sales").getAttribute("href")).toBe("/author/sales?range=year-to-date");
		go("/author/sales");
		go("/author");
		expect(tab("Sales").getAttribute("href")).toBe("/author/sales");

		go("/author/sales?range=previous-year");
		unmount(app);
		go("/my-flashcards");
		go("/author");
		app = mount(Layout, { target, props: { children } });
		flushSync();
		expect(tab("Sales").getAttribute("href")).toBe("/author/sales");
		unmount(app);
		target.remove();
	});

	it("a clicked tab is chosen at once, while its page is still loading, and goes back if the page never comes", () => {
		const state = $state({ url: new URL("http://localhost/author"), data: { pageTitle: "Author dashboard" } });
		page.current = state;
		const loading = $state({ to: null });
		navigating.current = loading;
		const target = document.createElement("div");
		document.body.append(target);
		const children = createRawSnippet(() => ({ render: () => "<p></p>" }));
		const app = mount(Layout, { target, props: { children } });
		flushSync();
		const current = () => target.querySelector(".tabs a[aria-current]").textContent;

		expect(current()).toBe("Decks");
		loading.to = { url: new URL("http://localhost/author/payouts") };
		flushSync();
		expect(current()).toBe("Payouts");
		loading.to = null;
		flushSync();
		expect(current()).toBe("Decks");
		loading.to = { url: new URL("http://localhost/marketplace") };
		flushSync();
		expect(current()).toBe("Decks");
		unmount(app);
		target.remove();
	});
});
