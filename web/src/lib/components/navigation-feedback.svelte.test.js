import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { mount, unmount, flushSync } from "svelte"

const navigating = vi.hoisted(() => ({ to: null }));
vi.mock("$app/state", () => ({ navigating }));

const state = $state({ to: null });
Object.defineProperty(navigating, "to", { get: () => state.to, configurable: true });

const { default: NavigationProgress } = await import("./NavigationProgress.svelte");
const { default: GlobalTooltip } = await import("./GlobalTooltip.svelte");

let component;
afterEach(() => {
	if (component) unmount(component);
	component = null;
	document.body.innerHTML = "";
	vi.useRealTimers();
});

describe("the bar at the top during a page change", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		state.to = null;
		component = mount(NavigationProgress, { target: document.body });
		flushSync();
	});
	const bar = () => document.body.querySelector(".bar");
	const go = to => { state.to = to; flushSync(); }

	it("stays away when the page arrives quickly", () => {
		go({ url: new URL("http://x/a") });
		vi.advanceTimersByTime(100);
		go(null);
		vi.advanceTimersByTime(500);
		flushSync();
		expect(bar()).toBeNull();
	});

	it("appears when the page takes longer, then fills and goes on arrival", () => {
		go({ url: new URL("http://x/a") });
		vi.advanceTimersByTime(160);
		flushSync();
		expect(bar()).not.toBeNull();
		go(null);
		expect(bar().classList.contains("finishing")).toBe(true);
		expect(bar().style.width).toBe("100%");
		vi.advanceTimersByTime(300);
		flushSync();
		expect(bar()).toBeNull();
	});

	it("keeps going, not restarting, when a second page change follows a slow one", () => {
		go({ url: new URL("http://x/a") });
		vi.advanceTimersByTime(160);
		flushSync();
		const first = bar();
		go({ url: new URL("http://x/b") });
		expect(bar()).toBe(first);
		expect(first.classList.contains("finishing")).toBe(false);
	});

	it("starts over cleanly when a page change begins while the last bar is fading", () => {
		go({ url: new URL("http://x/a") });
		vi.advanceTimersByTime(160);
		flushSync();
		go(null);
		go({ url: new URL("http://x/b") });
		flushSync();
		expect(bar()).toBeNull();
		vi.advanceTimersByTime(160);
		flushSync();
		expect(bar()).not.toBeNull();
		expect(bar().classList.contains("finishing")).toBe(false);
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
