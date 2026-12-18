import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

const nav = vi.hoisted(() => ({ preloadData: vi.fn(async () => ({})), goto: vi.fn(async () => {}) }));
vi.mock("$app/navigation", () => nav);
const { setupFreshPreload, forgetPreload } = await import("./fresh-preload.js");

let teardown;
let serverFetch;
const here = () => location.href;
const link = (href, attrs = {}) => {
	const a = Object.assign(document.createElement("a"), { href, textContent: href });
	for (const [k, v] of Object.entries(attrs)) a.setAttribute(k, v);
	document.body.append(a);
	return a;
}
const settle = async () => {
	for (let i = 0; i < 5; i++) await Promise.resolve();
}
const hover = async a => {
	a.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
	vi.advanceTimersByTime(50);
	await settle();
}
const press = async a => {
	a.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
	await settle();
}
const click = a => {
	const e = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
	a.addEventListener("click", ev => ev.preventDefault(), { once: true });
	a.dispatchEvent(e);
	return e;
}
const preloadsOf = href => nav.preloadData.mock.calls.filter(([h]) => h === new URL(href, location.href).href).length;

let clock = Date.now();
beforeEach(() => {
	clock += 3_600_000;
	vi.useFakeTimers({ now: clock });
	nav.preloadData.mockClear();
	nav.goto.mockClear();
	serverFetch = vi.fn(async () => new Response("{}"));
	window.fetch = serverFetch;
	teardown = setupFreshPreload();
	forgetPreload();
	nav.preloadData.mockClear();
});
afterEach(() => {
	teardown();
	document.body.innerHTML = "";
	vi.useRealTimers();
});

describe("preloading a page before the click", () => {
	it("starts on hover and once only while nothing has changed", async () => {
		const a = link("/my-flashcards");
		await hover(a);
		expect(preloadsOf("/my-flashcards")).toBe(1);
		a.dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
		document.body.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
		await hover(a);
		await press(a);
		expect(preloadsOf("/my-flashcards")).toBe(1);
	});

	it("starts on press without a hover, for touch", async () => {
		await press(link("/marketplace"));
		expect(preloadsOf("/marketplace")).toBe(1);
	});

	it("loads again on press when something was saved since the hover", async () => {
		const a = link("/my-flashcards");
		await hover(a);
		vi.advanceTimersByTime(10);
		await window.fetch("/_app/remote/abc/answer", { method: "POST" });
		vi.advanceTimersByTime(10);
		await press(a);
		expect(preloadsOf("/my-flashcards")).toBe(2);
		expect(nav.preloadData).toHaveBeenCalledWith(here());
	});

	it("loads again on press when the hover is over 30 seconds old", async () => {
		const a = link("/my-flashcards");
		await hover(a);
		vi.advanceTimersByTime(30_000);
		await press(a);
		expect(preloadsOf("/my-flashcards")).toBe(2);
	});

	it("does not count reads or the visitor counter as changes", async () => {
		const a = link("/my-flashcards");
		await hover(a);
		vi.advanceTimersByTime(10);
		await window.fetch("/_app/remote/abc/getDeck");
		await window.fetch("/u/api/send", { method: "POST" });
		await window.fetch("https://elsewhere.example/api", { method: "POST" });
		await press(a);
		expect(preloadsOf("/my-flashcards")).toBe(1);
		expect(serverFetch).toHaveBeenCalledTimes(3);
	});

	it("leaves out other sites, downloads, new tabs and the page you are on", async () => {
		for (const a of [
			link("https://lichess.org/analysis"),
			link("/export.csv", { download: "" }),
			link("/wiki", { target: "_blank" }),
			link("/privacy", { rel: "external" }),
			link(location.pathname)
		]) await press(a);
		expect(nav.preloadData).not.toHaveBeenCalled();
	});
});

describe("the click", () => {
	it("uses a fresh preload as it is", async () => {
		const a = link("/my-flashcards");
		await press(a);
		const e = click(a);
		expect(nav.goto).not.toHaveBeenCalled();
		expect(e.defaultPrevented).toBe(true);
	});

	it("loads the page anew when something was saved after the preload (keyboard, no press)", async () => {
		const a = link("/my-flashcards");
		await hover(a);
		vi.advanceTimersByTime(10);
		await window.fetch("/_app/remote/abc/answer", { method: "POST" });
		a.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
		const e = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
		a.dispatchEvent(e);
		expect(e.defaultPrevented).toBe(true);
		expect(nav.goto).toHaveBeenCalledWith(new URL("/my-flashcards", location.href).href, { invalidateAll: true });
	});

	it("loads anew while a save is still on its way", async () => {
		const a = link("/my-flashcards");
		let finish;
		serverFetch.mockImplementationOnce(() => new Promise(resolve => finish = resolve));
		await press(a);
		const saving = window.fetch("/_app/remote/abc/answer", { method: "POST" });
		const e = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
		a.dispatchEvent(e);
		expect(nav.goto).toHaveBeenCalledTimes(1);
		finish(new Response("{}"));
		await saving;
	});

	it("leaves ctrl-click to the browser", async () => {
		const a = link("/my-flashcards");
		await hover(a);
		vi.advanceTimersByTime(31_000);
		const e = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ctrlKey: true });
		a.dispatchEvent(e);
		expect(nav.goto).not.toHaveBeenCalled();
		expect(e.defaultPrevented).toBe(false);
	});

	it("starts clean after a page change", async () => {
		const a = link("/my-flashcards");
		await hover(a);
		forgetPreload();
		await settle();
		expect(nav.preloadData).toHaveBeenLastCalledWith(here());
		document.body.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
		await hover(a);
		expect(preloadsOf("/my-flashcards")).toBe(2);
	});
});
