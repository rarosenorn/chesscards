import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { mount, unmount, flushSync } from "svelte"

const navigating = vi.hoisted(() => ({ to: null }));
const page = vi.hoisted(() => ({ url: null }));
vi.mock("$app/state", () => ({ navigating, page }));

const state = $state({ to: null });
Object.defineProperty(navigating, "to", { get: () => state.to, configurable: true });

const { default: PageLoading } = await import("./PageLoading.svelte");
const { default: GlobalTooltip } = await import("./GlobalTooltip.svelte");
const { markedUrl } = await import("$lib/marked-url.js");

let component;
afterEach(() => {
	if (component) unmount(component);
	component = null;
	document.body.innerHTML = "";
	vi.useRealTimers();
});

describe("the page dimming while a slow page loads", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		state.to = null;
		component = mount(PageLoading, { target: document.body });
		flushSync();
	});
	const dimmed = () => document.documentElement.classList.contains("page-loading");
	const go = to => { state.to = to; flushSync(); }

	it("stays away when the page arrives quickly", () => {
		go({ url: new URL("http://x/a") });
		vi.advanceTimersByTime(350);
		go(null);
		vi.advanceTimersByTime(500);
		expect(dimmed()).toBe(false);
	});

	it("dims after 400 ms and lifts the moment the page arrives", () => {
		go({ url: new URL("http://x/a") });
		vi.advanceTimersByTime(410);
		expect(dimmed()).toBe(true);
		go(null);
		expect(dimmed()).toBe(false);
	});

	it("stays dimmed, without starting over, when a second page change follows a slow one", () => {
		go({ url: new URL("http://x/a") });
		vi.advanceTimersByTime(410);
		go({ url: new URL("http://x/b") });
		expect(dimmed()).toBe(true);
	});

	it("waits the full delay again after a page arrives", () => {
		go({ url: new URL("http://x/a") });
		vi.advanceTimersByTime(410);
		go(null);
		go({ url: new URL("http://x/b") });
		vi.advanceTimersByTime(350);
		expect(dimmed()).toBe(false);
		vi.advanceTimersByTime(60);
		expect(dimmed()).toBe(true);
	});

	it("leaves nothing dimmed when it goes away mid-load", () => {
		go({ url: new URL("http://x/a") });
		vi.advanceTimersByTime(410);
		unmount(component);
		component = null;
		expect(dimmed()).toBe(false);
	});
});

describe("what dims", () => {
	const SELECTOR = ":is(main, main :has(.page-chrome)) > :not(.page-chrome, :has(.page-chrome))";
	const dims = html => {
		document.body.innerHTML = `<div id="topbar"></div><main>${html}</main>`;
		return [...document.querySelectorAll(SELECTOR)].map(el => el.id);
	}

	it("all of a page with no tabs or menus", () => {
		expect(dims(`<div id="a"><p id="a1"></p></div><div id="b"></div>`)).toEqual(["a", "b"]);
	});

	it("a deck's page under its tabs, not the tabs", () => {
		expect(dims(`<div id="bar" class="page-chrome"><a id="tab"></a></div><div id="page"><p id="text"></p></div>`)).toEqual(["page"]);
	});

	it("a page's title and content beside tabs in its heading, not the tabs", () => {
		expect(dims(`<div id="card"><div id="heading"><h1 id="title"></h1><nav id="tabs" class="page-chrome"></nav></div><div id="content"></div></div>`))
			.toEqual(["title", "content"]);
	});

	it("the page beside a side menu, not the menu", () => {
		expect(dims(`<div id="grid"><div id="left"><nav id="menu" class="page-chrome"></nav></div><div id="column"><div id="card"></div></div></div>`))
			.toEqual(["column"]);
	});
});

describe("which tab or menu entry is marked", () => {
	beforeEach(() => {
		page.url = new URL("http://x/author");
		state.to = null;
	});
	const ours = url => url.pathname.startsWith("/author");

	it("the page shown, when nothing is loading", () => {
		expect(markedUrl(ours).pathname).toBe("/author");
	});

	it("the page being loaded, when it is one of theirs", () => {
		state.to = { url: new URL("http://x/author/sales") };
		expect(markedUrl(ours).pathname).toBe("/author/sales");
	});

	it("the page shown, when the one loading is somewhere else", () => {
		state.to = { url: new URL("http://x/marketplace") };
		expect(markedUrl(ours).pathname).toBe("/author");
	});
});

describe("the tooltip near the window's edges", () => {
	const hoverAt = (el, x, y) => {
		el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, clientX: x, clientY: y }));
		vi.advanceTimersByTime(300);
		flushSync();
		return document.body.querySelector(".tip-bubble");
	}
	beforeEach(() => {
		vi.useFakeTimers();
		window.innerWidth = 1000;
		window.innerHeight = 800;
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () {
			return this.classList.contains("tip-bubble") ? { width: 120, height: 26 } : { width: 0, height: 0 };
		});
		component = mount(GlobalTooltip, { target: document.body });
	});
	afterEach(() => vi.restoreAllMocks());

	it("sits under the pointer when there is room", () => {
		const button = Object.assign(document.createElement("button"), { title: "Shortcut key: z" });
		document.body.append(button);
		const tip = hoverAt(button, 400, 300);
		expect(tip.textContent.trim()).toBe("Shortcut key: z");
		expect([tip.style.left, tip.style.top, tip.style.visibility]).toEqual(["400px", "320px", ""]);
	});

	it("goes above the pointer at the bottom and stays inside at the right", () => {
		const button = Object.assign(document.createElement("button"), { title: "Shortcut key: z" });
		document.body.append(button);
		const tip = hoverAt(button, 990, 790);
		expect(tip.style.left).toBe(1000 - 120 - 8 + "px");
		expect(tip.style.top).toBe(790 - 26 - 8 + "px");
	});
});
