import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

const nav = vi.hoisted(() => ({ preloadData: vi.fn(async () => ({})) }));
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
	for (let i = 0; i < 6; i++) await Promise.resolve();
}
const hover = async a => {
	a.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
	vi.advanceTimersByTime(50);
	await settle();
}
const leave = () => document.body.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
const press = async a => {
	a.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
	await settle();
}
const preloadsOf = href => nav.preloadData.mock.calls.filter(([h]) => h === new URL(href, location.href).href).length;
const drops = () => nav.preloadData.mock.calls.filter(([h]) => h === here()).length;

beforeEach(async () => {
	vi.useFakeTimers();
	serverFetch = vi.fn(async () => new Response("{}"));
	window.fetch = serverFetch;
	teardown = setupFreshPreload();
	forgetPreload();
	await settle();
	nav.preloadData.mockClear();
});
afterEach(() => {
	teardown();
	document.body.innerHTML = "";
	vi.useRealTimers();
});

describe("loading a page ahead", () => {
	it("starts on hover, once, and press does not load it again", async () => {
		const a = link("/my-flashcards");
		await hover(a);
		leave();
		await hover(a);
		await press(a);
		expect(preloadsOf("/my-flashcards")).toBe(1);
	});

	it("starts on press without a hover, for touch", async () => {
		await press(link("/marketplace"));
		expect(preloadsOf("/marketplace")).toBe(1);
	});

	it("is thrown away the moment something is saved, and press loads it again", async () => {
		const a = link("/my-flashcards");
		await hover(a);
		const before = drops();
		await window.fetch("/_app/remote/abc/answer", { method: "POST" });
		await settle();
		expect(drops()).toBeGreaterThan(before);
		await press(a);
		expect(preloadsOf("/my-flashcards")).toBe(2);
	});

	it("is thrown away after 10 seconds, so a keyboard shortcut or a later goto loads fresh", async () => {
		const a = link("/my-flashcards");
		await hover(a);
		const before = drops();
		vi.advanceTimersByTime(9_999);
		await settle();
		expect(drops()).toBe(before);
		vi.advanceTimersByTime(1);
		await settle();
		expect(drops()).toBe(before + 1);
		await press(a);
		expect(preloadsOf("/my-flashcards")).toBe(2);
	});

	it("waits while a save is on its way, and anything loaded meanwhile is thrown away when it lands", async () => {
		const a = link("/my-flashcards");
		let finish;
		serverFetch.mockImplementationOnce(() => new Promise(resolve => finish = resolve));
		const saving = window.fetch("/_app/remote/abc/answer", { method: "POST" });
		await press(a);
		expect(preloadsOf("/my-flashcards")).toBe(0);
		finish(new Response("{}"));
		await saving;
		await settle();
		leave();
		await hover(a);
		expect(preloadsOf("/my-flashcards")).toBe(1);
	});

	it("does not count reads or the visitor counter as changes", async () => {
		const a = link("/my-flashcards");
		await hover(a);
		const before = drops();
		await window.fetch("/_app/remote/abc/getDeck");
		await window.fetch("/u/api/send", { method: "POST" });
		await window.fetch("https://elsewhere.example/api", { method: "POST" });
		await settle();
		expect(drops()).toBe(before);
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

	it("starts clean after a page change", async () => {
		const a = link("/my-flashcards");
		await hover(a);
		forgetPreload();
		await settle();
		expect(nav.preloadData).toHaveBeenLastCalledWith(here());
		leave();
		await hover(a);
		expect(preloadsOf("/my-flashcards")).toBe(2);
	});
});
