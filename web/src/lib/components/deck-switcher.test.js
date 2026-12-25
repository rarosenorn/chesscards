import { describe, it, expect, vi } from "vitest"
import { mount, unmount, tick, createRawSnippet } from "svelte"

// The deck pages' layout mounted outside the app, on whichever tab the
// address names: what the arrow beside the deck's name, and the names before
// it, lead to.
const state = vi.hoisted(() => ({ page: { url: new URL("http://localhost/"), params: {} }, navigating: { to: null }, leave: null }));
vi.mock("$app/state", () => ({ get page() { return state.page }, get navigating() { return state.navigating } }));
// the layout's beforeNavigate is kept, to be called as a navigation would
vi.mock("$app/navigation", () => ({ beforeNavigate: fn => { state.leave = fn }, goto: vi.fn(), preloadCode: () => {} }));
vi.mock("$lib/modals.svelte.js", () => ({ confirmModal: vi.fn(async () => true), modalState: { current: null } }));

const { default: Layout } = await import("../../routes/(standard-layout)/my-flashcards/[id=uuid]/+layout@.svelte");
const { default: Harness } = await import("./deck-layout-harness.svelte");
const { reactiveProps } = await import("./move-ref-click.svelte.js");
const { goto } = await import("$app/navigation");
const { confirmModal } = await import("$lib/modals.svelte.js");

// "inner" sits inside "top"; inside it are one deck of the user's own and a
// marketplace deck taken (no Add cards there); beside it, a deck with one inside
const deck = {
	id: "inner", name: "Inner", isMarketplace: false,
	ancestors: [{ id: "top", name: "Top", bought: false }],
	tree: [
		{ id: "top", name: "Top", bought: false, level: 0 },
		{ id: "inner", name: "Inner", bought: false, level: 1 },
		{ id: "own", name: "Own", bought: false, level: 2 },
		{ id: "taken", name: "Taken", bought: true, level: 2 },
		{ id: "beside", name: "Beside", bought: false, level: 1 },
		{ id: "under", name: "Under", bought: false, level: 2 }
	],
	decks: [
		{ id: "inner", name: "Inner", position: 1, parent_id: null, in_order: true, bought: false },
		{ id: "own", name: "Own", position: 1, parent_id: "inner", in_order: true, bought: false },
		{ id: "taken", name: "Taken", position: 2, parent_id: "inner", in_order: true, bought: true }
	],
	cards: []
};

// the layout warms the card editor once the page is idle: not wanted here;
// and jsdom has no ResizeObserver for the names that shorten when cut
window.requestIdleCallback = () => {};
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

const open = async path => {
	state.page = { url: new URL(`http://localhost/my-flashcards/inner/${path}`), params: { id: "inner" } };
	const target = document.createElement("div");
	document.body.append(target);
	const app = mount(Layout, {
		target,
		props: { data: { deck: structuredClone(deck) }, children: createRawSnippet(() => ({ render: () => "<p></p>" })) }
	});
	await tick();
	target.querySelector(".switcher-toggle")?.click();
	await tick();
	const view = {
		options: () => Object.fromEntries([...target.querySelectorAll(".switcher-menu .option:not(.folded) a")].map(a => [a.textContent.trim(), a.getAttribute("href")])),
		expander: name => [...target.querySelectorAll(".switcher-menu .option")].find(row => row.textContent.trim() === name)?.querySelector(".expander"),
		menu: () => target.querySelector(".switcher-menu"),
		toggle: async () => { target.querySelector(".switcher-toggle").click(); await tick() },
		crumb: name => [...target.querySelectorAll(".breadcrumbs a.crumb")].find(a => a.textContent.trim() === name)?.getAttribute("href"),
		label: () => target.querySelector(".switcher-toggle")?.getAttribute("aria-label") ?? null,
		close: () => { unmount(app); target.remove(); }
	};
	return view;
}

describe("the deck's tabs", () => {
	it("mark the tab clicked at once, and not when leaving the deck", async () => {
		state.navigating = reactiveProps({ to: null });
		const view = await open("study");
		const current = () => document.querySelector(".tabs a[aria-current='true']")?.textContent.split("Shortcut key")[0].trim();
		expect(current()).toBe("Study");
		expect([...document.querySelectorAll(".tabs u")].map(u => u.textContent).join("")).toBe("SBADi");
		state.navigating.to = { url: new URL("http://localhost/my-flashcards/inner/browse") };
		await tick();
		expect(current()).toBe("Browse");
		state.navigating.to = { url: new URL("http://localhost/my-flashcards/own/browse") };
		await tick();
		expect(current()).toBe("Study");
		state.navigating.to = { url: new URL("http://localhost/marketplace") };
		await tick();
		expect(current()).toBe("Study");
		state.navigating.to = null;
		await tick();
		expect(current()).toBe("Study");
		view.close();
		state.navigating = { to: null };
	})
})

describe("the arrow beside the deck's name", () => {
	it("is there on every tab, and leads to the same tab of the deck chosen", async () => {
		for (const tab of ["study", "browse", "add-cards", "deck", "settings"]) {
			const view = await open(tab);
			expect(view.label()).toBe(tab === "study" ? "Choose what to study" : "Choose a deck");
			expect(view.options().Top).toBe(`/my-flashcards/top/${tab}`);
			expect(view.options().Own).toBe(`/my-flashcards/own/${tab}`);
			// and the decks beside it, under the same top deck
			expect(view.options().Beside).toBe(`/my-flashcards/beside/${tab}`);
			// so do the names before the deck's
			expect(view.crumb("Top")).toBe(`/my-flashcards/top/${tab}`);
			view.close();
		}
	})

	it("opens on the way down to the deck shown and that deck; a plus opens and closes a deck there and then", async () => {
		const view = await open("study");
		expect(Object.keys(view.options())).toEqual(["Top", "Inner", "Own", "Taken", "Beside"]);
		expect(view.expander("Own").classList.contains("empty")).toBe(true);
		view.expander("Beside").click();
		await tick();
		expect(view.options().Under).toBe("/my-flashcards/under/study");
		expect(view.menu()).not.toBe(null);
		expect(goto).not.toHaveBeenCalled();
		view.expander("Top").click();
		await tick();
		expect(Object.keys(view.options())).toEqual(["Top"]);
		// opened again, it is as it was at the start
		await view.toggle();
		await view.toggle();
		expect(Object.keys(view.options())).toEqual(["Top", "Inner", "Own", "Taken", "Beside"]);
		view.close();
	})

	it("leads to a marketplace deck's Study where it has no such tab", async () => {
		let view = await open("add-cards");
		expect(view.options().Taken).toBe("/my-flashcards/taken/study");
		view.close();
		view = await open("browse");
		expect(view.options().Taken).toBe("/my-flashcards/taken/browse");
		view.close();
	})

	it("leads from a page off a tab to that tab of the deck chosen", async () => {
		const view = await open("add-cards/more");
		expect(view.options().Own).toBe("/my-flashcards/own/add-cards");
		view.close();
	})

	// Turned to another deck, the layout stays and its page goes on: each
	// deck's pages start afresh, with nothing kept for the deck before.
	const at = (id, path) => ({ url: new URL(`http://localhost/my-flashcards/${id}/${path}`), params: { id } });
	const openHarness = async () => {
		state.page = reactiveProps(at("inner", "browse"));
		const target = document.createElement("div");
		document.body.append(target);
		const seen = [];
		const decks = [];
		const props = reactiveProps({ data: { deck: structuredClone(deck) }, onMounted: (drafts, deckId) => { seen.push(drafts); decks.push(deckId) } });
		const app = mount(Harness, { target, props });
		await tick();
		return {
			seen,
			decks,
			// a navigation as SvelteKit makes it: beforeNavigate, then the page
			go: async (id, path) => {
				const nav = { to: { url: at(id, path).url }, cancel: vi.fn(), willUnload: false };
				state.leave(nav);
				await tick();
				if (nav.cancel.mock.calls.length) return nav;
				Object.assign(state.page, at(id, path));
				props.data = { deck: { ...structuredClone(deck), id, name: id } };
				await tick();
				return nav;
			},
			close: () => { unmount(app); target.remove(); }
		};
	}

	it("starts the page of the deck turned to afresh, without the last deck's drafts", async () => {
		const view = await openHarness();
		expect(view.seen).toHaveLength(1);
		view.seen[0].browse = { selectedCardId: "a card of Inner", sortColumn: "order", sortDescending: false };
		await view.go("own", "browse");
		expect(view.seen).toHaveLength(2);
		expect(view.seen[1].browse).toBe(null);
		view.close();
	})

	it("gives the page of the deck turned to that deck from its start", async () => {
		const view = await openHarness();
		await view.go("own", "browse");
		expect(view.decks).toEqual(["inner", "own"]);
		view.close();
	})

	it("asks about unsaved changes every time a deck is left, not only the first", async () => {
		const view = await openHarness();
		const editing = () => { view.seen.at(-1).addCards2 = { blocks: [{ type: "chessboards", content: [{}] }] } };
		editing();
		let nav = await view.go("own", "browse");
		expect(nav.cancel).toHaveBeenCalled();
		await tick();
		expect(confirmModal).toHaveBeenCalledTimes(1);
		expect(goto).toHaveBeenCalledTimes(1);
		// the confirmed navigation goes through
		nav = await view.go("own", "browse");
		expect(nav.cancel).not.toHaveBeenCalled();
		// and the next deck left with unsaved work asks again
		editing();
		nav = await view.go("inner", "browse");
		expect(nav.cancel).toHaveBeenCalled();
		view.close();
	})
})

describe("the names before the deck's", () => {
	const crumbsOf = async ancestors => {
		state.page = { url: new URL("http://localhost/my-flashcards/deep/study"), params: { id: "deep" } };
		const target = document.createElement("div");
		document.body.append(target);
		const decks = [{ id: "deep", name: "Deep", position: 1, parent_id: null, in_order: true, bought: false }];
		const app = mount(Layout, {
			target,
			props: {
				data: { deck: {
					id: "deep", name: "Deep", isMarketplace: false, ancestors: ancestors.map(a => ({ ...a, bought: false })), decks, cards: [],
					tree: [...ancestors, { id: "deep", name: "Deep" }].map((a, level) => ({ ...a, bought: false, level }))
				} },
				children: createRawSnippet(() => ({ render: () => "<p></p>" }))
			}
		});
		await tick();
		const text = target.querySelector(".breadcrumbs").textContent.replace(/\s+/g, "");
		const links = [...target.querySelectorAll(".breadcrumbs a.crumb")].map(a => a.textContent.trim());
		target.querySelector(".switcher-toggle").click();
		await tick();
		const options = [...target.querySelectorAll(".switcher-menu .option:not(.folded) a")].map(a => a.textContent.trim());
		const maxHeight = target.querySelector(".switcher-menu").style.maxHeight;
		unmount(app);
		target.remove();
		return { text, links, options, maxHeight };
	}

	it("are the deck at the top, with any between folded into an ellipsis the arrow still reaches, in a menu that stops at the window's edge", async () => {
		expect((await crumbsOf([{ id: "top", name: "Top" }])).text).toBe("Myflashcards->Top->Deep");
		const deep = await crumbsOf([{ id: "top", name: "Top" }, { id: "middle", name: "Middle" }]);
		expect(deep.text).toBe("Myflashcards->Top->…->Deep");
		expect(deep.links).toContain("Top");
		expect(deep.links).not.toContain("Middle");
		expect(deep.options).toEqual(expect.arrayContaining(["Top", "Middle", "Deep"]));
		expect(deep.maxHeight).toBe(`${window.innerHeight - 16}px`);
	})
})

describe("the arrow beside the deck's name in zen mode", () => {
	const zenState = async () => await import("$lib/zen-state.svelte.js");

	it("keeps the bars up while its choice is open; Escape closes the choice and stays in zen", async () => {
		const { zen, zenHidden } = await zenState();
		Object.assign(zen, { on: true, studying: true, peeking: false, choosing: false });
		const view = await open("study");
		expect([zen.choosing, zenHidden()]).toEqual([true, false]);
		const escape = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
		window.dispatchEvent(escape);
		await tick();
		expect([zen.choosing, zenHidden(), zen.on, escape.defaultPrevented]).toEqual([false, true, true, true]);
		expect(document.querySelector(".switcher-menu")).toBe(null);
		view.close();
	})
})
