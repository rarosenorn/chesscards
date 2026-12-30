import { describe, it, expect, beforeEach, vi } from "vitest"
import { mount, unmount, tick, flushSync } from "svelte"

// My flashcards mounted outside the app, with the app's modal host beside it:
// the server it asks to make and move decks is a stand-in that records what
// it was asked.
const remote = vi.hoisted(() => ({
	createDeck: vi.fn(async () => ({})),
	renameDeck: vi.fn(async () => {}),
	moveDeck: vi.fn(async () => {}),
	flattenDeck: vi.fn(async () => {}),
	deleteDeck: vi.fn(async () => {})
}));
vi.mock("./decks.remote.js", () => remote);
vi.mock("$app/state", () => ({ page: { data: { pageTitle: "My flashcards" } } }));
vi.mock("$app/navigation", () => ({ invalidateAll: vi.fn(async () => {}) }));

const { default: Page } = await import("./+page@.svelte");
const { default: ModalHost } = await import("$lib/components/ModalHost.svelte");

// rows as decks.getListing gives them, in reading order
const row = (id, level, parent_id, extra = {}) => ({
	id, name: id, parent_id, level, in_order: true, bought: false, instance_id: null,
	holdsDecks: false, locked: false, new: 0, learn: 0, review: 0, total: 0, ...extra
});
// Course (Ch1, Ch2) · Empty · Taken [a marketplace deck] (Inside)
const listing = () => [
	row("Course", 0, null, { holdsDecks: true, total: 5, new: 5 }),
	row("Ch1", 1, "Course", { total: 2, new: 2 }),
	row("Ch2", 1, "Course", { total: 3, new: 3, locked: true }),
	row("Empty", 0, null),
	row("Taken", 0, null, { bought: true, instance_id: "Taken", holdsDecks: true, total: 4 }),
	row("Inside", 1, "Taken", { bought: true, instance_id: "Taken", total: 4 })
];

describe("My flashcards", () => {
	const storage = () => {
		const kept = new Map();
		return { getItem: key => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, String(value)) }, removeItem: key => { kept.delete(key) } };
	}
	beforeEach(() => {
		vi.stubGlobal("localStorage", storage());
		for (const fn of Object.values(remote)) fn.mockClear();
		HTMLDialogElement.prototype.showModal ??= function () { this.open = true };
		HTMLDialogElement.prototype.close ??= function () { this.open = false; this.dispatchEvent(new Event("close")) };
	});

	const open = async (decks = listing()) => {
		const target = document.createElement("div");
		document.body.append(target);
		const host = mount(ModalHost, { target });
		const app = mount(Page, { target, props: { data: { decks, activity: { days: [], forecast: [], today: "2026-10-16" } } } });
		await tick();
		const rowEl = id => target.querySelector(`tr[data-row-id="${id}"]`);
		const buttons = within => [...(within ?? target).querySelectorAll("button")];
		const button = (label, within) => buttons(within).find(el => el.textContent.trim() === label);
		const settle = async () => { for (let i = 0; i < 5; i++) { await tick(); await new Promise(resolve => setTimeout(resolve)); } };
		return {
			target, rowEl, button, settle,
			shown: () => [...target.querySelectorAll("tr[data-row-id]")].map(tr => tr.dataset.rowId),
			menu: () => target.querySelector(".context-menu"),
			menuItems: () => [...target.querySelectorAll(".context-menu :is(button, a)")].map(el => el.textContent.trim()),
			dialog: () => target.querySelector("dialog"),
			wheel: async id => { rowEl(id).querySelector(".wheel").click(); await tick(); },
			press: async (label, within) => { button(label, within).click(); await settle(); },
			close: () => { unmount(app); unmount(host); target.remove(); }
		};
	}

	it("lists the top decks, and opens a deck onto the decks inside it", async () => {
		const page = await open();
		expect(page.shown()).toEqual(["Course", "Empty", "Taken"]);
		page.rowEl("Course").querySelector(".expander").click();
		await tick();
		expect(page.shown()).toEqual(["Course", "Ch1", "Ch2", "Empty", "Taken"]);
		// no lock on a deck progression holds shut
		expect(page.rowEl("Ch2").querySelector("[aria-label=Locked]")).toBeFalsy();
		page.close();
	})

	it("offers each kind of deck what is its to do", async () => {
		const page = await open();
		await page.wheel("Course");
		expect(page.menuItems()).toEqual(["Rename", "Move to", "Create subdeck", "Settings", "Flatten", "Delete"]);
		expect(page.menu().children[4].getAttribute("role")).toBe("separator");
		expect(page.menu().children[6].getAttribute("role")).not.toBe("separator");
		await page.wheel("Empty");
		expect(page.menuItems()).toEqual(["Rename", "Move to", "Create subdeck", "Settings", "Delete"]);
		expect(page.menu().children[4].getAttribute("role")).toBe("separator");
		await page.wheel("Taken");
		expect(page.menuItems()).toEqual(["Move to", "Settings", "Remove"]);
		expect(page.menu().children[2].getAttribute("role")).toBe("separator");
		page.rowEl("Taken").querySelector(".expander").click();
		await tick();
		// a deck inside a marketplace deck has only its settings
		await page.wheel("Inside");
		expect(page.menuItems()).toEqual(["Settings"]);
		expect(page.menu().querySelector("a").getAttribute("href")).toBe("/my-flashcards/Inside/settings");
		page.close();
	})

	it("offers no Flatten on a deck whose only decks inside are marketplace decks", async () => {
		const page = await open([
			row("Mine", 0, null, { holdsDecks: true, total: 4 }),
			row("Taken", 1, "Mine", { bought: true, instance_id: "Taken", total: 4 })
		]);
		await page.wheel("Mine");
		expect(page.menuItems()).toEqual(["Rename", "Move to", "Create subdeck", "Settings", "Delete"]);
		page.close();
	})

	const typeName = async (page, text) => {
		const input = page.dialog().querySelector("input");
		input.value = text;
		input.dispatchEvent(new Event("input", { bubbles: true }));
		await page.settle();
	}

	it("deletes a deck once its name is typed out, and not on Cancel", async () => {
		const page = await open();
		await page.wheel("Course");
		await page.press("Delete");
		expect(page.dialog().textContent).toContain("Delete deck");
		expect(page.dialog().textContent).toContain(`This permanently deletes "Course", every deck and card inside it and their progress.`);
		expect(page.dialog().textContent).not.toContain("marketplace");
		await typeName(page, "Cours");
		expect(page.button("Delete deck", page.dialog()).disabled).toBe(true);
		await page.press("Cancel", page.dialog());
		expect(remote.deleteDeck).not.toHaveBeenCalled();
		await page.wheel("Course");
		await page.press("Delete");
		await typeName(page, "Course");
		expect(page.button("Delete deck", page.dialog()).disabled).toBe(false);
		await page.press("Delete deck", page.dialog());
		expect(remote.deleteDeck).toHaveBeenCalledWith({ id: "Course" });
		expect(page.dialog().open).toBe(false);
		page.close();
	})

	it("says the marketplace decks inside a deck deleted move to the top", async () => {
		const page = await open([
			row("Mine", 0, null, { holdsDecks: true, total: 4 }),
			row("Taken", 1, "Mine", { bought: true, instance_id: "Taken", total: 4 })
		]);
		await page.wheel("Mine");
		await page.press("Delete");
		expect(page.dialog().textContent).toContain("The marketplace decks inside it move to the top of your list.");
		await page.press("Cancel", page.dialog());
		page.close();
	})

	it("removes a marketplace deck taken once its name is typed out", async () => {
		const page = await open();
		await page.wheel("Taken");
		await page.press("Remove");
		expect(page.dialog().textContent).toContain(`This removes "Taken" from your decks, and your progress on it. You can take it again from the marketplace.`);
		await typeName(page, "Taken");
		await page.press("Remove deck", page.dialog());
		expect(remote.deleteDeck).toHaveBeenCalledWith({ id: "Taken" });
		page.close();
	})

	it("says so when the server does not delete the deck", async () => {
		remote.deleteDeck.mockRejectedValueOnce({ body: { message: "Unauthorized" } });
		const page = await open();
		await page.wheel("Empty");
		await page.press("Delete");
		await typeName(page, "Empty");
		await page.press("Delete deck", page.dialog());
		expect(page.dialog().textContent).toContain("Could not delete the deck");
		await page.press("OK", page.dialog());
		page.close();
	})

	it("makes a deck inside another, asking its name", async () => {
		const page = await open();
		await page.wheel("Course");
		await page.press("Create subdeck");
		expect(page.dialog().textContent).toContain("Create deck");
		const input = page.dialog().querySelector("input");
		input.value = "Ch3";
		input.dispatchEvent(new Event("input", { bubbles: true }));
		await page.press("Create", page.dialog());
		expect(remote.createDeck).toHaveBeenCalledWith({ name: "Ch3", parentId: "Course" });
		page.close();
	})

	it("the popup's × closes it, nothing made; its field is labelled Name", async () => {
		const page = await open();
		await page.wheel("Course");
		await page.press("Create subdeck");
		const input = page.dialog().querySelector("input");
		expect(page.dialog().querySelector(`label[for="${input.id}"]`).textContent).toBe("Name");
		const close = page.dialog().querySelector("button[aria-label=Close]");
		close.click();
		await page.settle();
		expect(page.dialog().open).toBe(false);
		expect(remote.createDeck).not.toHaveBeenCalled();
		page.close();
	})

	it("asks the name again when the server refuses it, saying why", async () => {
		remote.renameDeck.mockRejectedValueOnce({ body: { message: "There is already a deck with this name there" } });
		const page = await open();
		await page.wheel("Empty");
		await page.press("Rename");
		const input = page.dialog().querySelector("input");
		expect(input.value).toBe("Empty");
		input.value = "Course";
		input.dispatchEvent(new Event("input", { bubbles: true }));
		await page.press("Rename", page.dialog());
		expect(page.dialog().textContent).toContain("There is already a deck with this name there");
		expect(page.dialog().querySelector("input").value).toBe("Course");
		await page.press("Cancel", page.dialog());
		expect(remote.renameDeck).toHaveBeenCalledTimes(1);
		page.close();
	})

	it("moves a deck through Move to, anywhere but inside itself", async () => {
		const page = await open();
		await page.wheel("Course");
		await page.press("Move to");
		const choices = [...page.dialog().querySelectorAll("[role=radio]")].map(el => el.textContent.trim());
		expect(choices).toEqual(["Top of the list", "Empty"]);
		// the deck itself stands where it is, dimmed, not to be chosen
		expect(page.dialog().querySelector(".destination.here").textContent.trim()).toBe("Course");
		await page.press("Empty", page.dialog());
		await page.press("Move", page.dialog());
		expect(remote.moveDeck).toHaveBeenCalledWith({ id: "Course", parentId: "Empty", index: null });
		page.close();
	})

	it("Move to draws its own scrollbar while the list is longer than the popup: dragged, paged, and a drag let go on the backdrop leaves the popup open", async () => {
		const page = await open();
		await page.wheel("Course");
		await page.press("Move to");
		const dialog = page.dialog();
		const body = dialog.querySelector(".scroller");
		const track = () => dialog.querySelector(".track");
		const thumb = () => dialog.querySelector(".thumb");
		const scrolled = () => { body.dispatchEvent(new Event("scroll")); flushSync(); };
		const pointer = (type, el, clientY) => el.dispatchEvent(new MouseEvent(type, { clientY, bubbles: true, cancelable: true }));
		// jsdom lays nothing out: a list of 1208px in a popup whose list shows 408
		let full = 1208, top = 0;
		Object.defineProperty(body, "clientHeight", { configurable: true, get: () => 408 });
		Object.defineProperty(body, "scrollHeight", { configurable: true, get: () => full });
		Object.defineProperty(body, "scrollTop", { configurable: true, get: () => top, set: value => { top = Math.max(0, Math.min(full - 408, value)); } });
		expect(track()).toBeFalsy();
		scrolled();
		// the thumb is to the track (408 less 4px each end) as what shows is to the whole
		expect(parseFloat(thumb().style.height)).toBeCloseTo(400 * 408 / 1208);
		expect(parseFloat(thumb().style.top)).toBe(0);
		const room = 400 - 400 * 408 / 1208;
		pointer("pointerdown", thumb(), 100);
		pointer("pointermove", window, 150);
		expect(body.scrollTop).toBeCloseTo(50 * 800 / room);
		scrolled();
		expect(parseFloat(thumb().style.top)).toBeCloseTo(50);
		// let go on the backdrop: the popup stays; the list no longer follows the pointer
		pointer("pointerup", window, 900);
		dialog.click();
		await page.settle();
		expect(dialog.open).toBe(true);
		const after = body.scrollTop;
		pointer("pointermove", window, 300);
		expect(body.scrollTop).toBe(after);
		// a press on the track below the thumb pages down, above it pages up
		pointer("pointerdown", track(), 380);
		expect(body.scrollTop).toBeCloseTo(after + 408 * 0.9);
		scrolled();
		pointer("pointerdown", track(), 1);
		expect(body.scrollTop).toBeCloseTo(after);
		// the list grows short enough to show whole (a deck closed): no scrollbar
		full = 408;
		body.append(document.createElement("div"));
		await new Promise(resolve => setTimeout(resolve, 50));
		flushSync();
		expect(track()).toBeFalsy();
		// a press and click on the backdrop itself still closes it
		pointer("pointerdown", dialog, 900);
		dialog.click();
		await page.settle();
		expect(dialog.open).toBe(false);
		expect(remote.moveDeck).not.toHaveBeenCalled();
		page.close();
	})

	it("shows Move to's tree closed, wide and tall, but for the way down to where the deck stands", async () => {
		const decks = [
			row("Course", 0, null, { holdsDecks: true }),
			row("Ch1", 1, "Course", { holdsDecks: true }),
			row("Sec", 2, "Ch1"),
			row("Ch2", 1, "Course"),
			row("Other", 0, null, { holdsDecks: true }),
			row("Part", 1, "Other"),
			row("Taken", 0, null, { bought: true, instance_id: "Taken" })
		];
		const page = await open(decks);
		const rows = () => [...page.dialog().querySelectorAll(".destination")].map(el => el.textContent.trim());
		const plus = name => [...page.dialog().querySelectorAll(".destination")].find(el => el.textContent.trim() === name).querySelector(".expander");
		page.rowEl("Course").querySelector(".expander").click();
		await tick();
		page.rowEl("Ch1").querySelector(".expander").click();
		await tick();
		await page.wheel("Sec");
		await page.press("Move to");
		expect(page.dialog().style.width).toBe("770px");
		expect(page.dialog().classList.contains("tall")).toBe(true);
		expect(rows()).toEqual(["Top of the list", "Course", "Ch1", "Sec", "Ch2", "Other"]);
		// a deck with nothing to move into inside has no plus; Sec's insides are not choices
		expect(plus("Other").classList.contains("empty")).toBe(false);
		expect(plus("Ch2").classList.contains("empty")).toBe(true);
		expect(plus("Sec").classList.contains("empty")).toBe(true);
		plus("Other").click();
		await tick();
		expect(rows()).toEqual(["Top of the list", "Course", "Ch1", "Sec", "Ch2", "Other", "Part"]);
		plus("Course").click();
		await tick();
		expect(rows()).toEqual(["Top of the list", "Course", "Other", "Part"]);
		// a press on the plus opens and closes, it does not choose
		expect(page.dialog().querySelector(".destination.chosen")).toBeFalsy();
		await page.press("Part", page.dialog());
		await page.press("Move", page.dialog());
		expect(remote.moveDeck).toHaveBeenCalledWith({ id: "Sec", parentId: "Part", index: null });
		// Course, closed in Move to, stays open in the list; Other opens there,
		// down to where the deck went
		expect(page.shown()).toEqual(["Course", "Ch1", "Sec", "Ch2", "Other", "Part", "Taken"]);
		// the next Move to starts afresh: a top deck, nothing open
		await page.wheel("Other");
		await page.press("Move to");
		expect(rows()).toEqual(["Top of the list", "Course", "Other"]);
		await page.press("Cancel", page.dialog());
		page.close();
	})

	it("Move to: closing the deck round the one chosen chooses it instead, and the list opens down to where the deck went", async () => {
		const decks = [
			row("Course", 0, null, { holdsDecks: true }),
			row("Ch1", 1, "Course", { holdsDecks: true }),
			row("Sec", 2, "Ch1"),
			row("Other", 0, null)
		];
		const page = await open(decks);
		const plus = name => [...page.dialog().querySelectorAll(".destination")].find(el => el.textContent.trim() === name).querySelector(".expander");
		const chosen = () => page.dialog().querySelector(".destination.chosen")?.textContent.trim();
		await page.wheel("Other");
		await page.press("Move to");
		plus("Course").click();
		await tick();
		plus("Ch1").click();
		await tick();
		await page.press("Sec", page.dialog());
		plus("Ch1").click();
		await tick();
		expect(chosen()).toBe("Ch1");
		// closing one that does not hold the choice leaves it be
		plus("Ch1").click();
		await tick();
		await page.press("Sec", page.dialog());
		await page.press("Move", page.dialog());
		expect(remote.moveDeck).toHaveBeenLastCalledWith({ id: "Other", parentId: "Sec", index: null });
		// the list was all closed: it opens the whole way down to Sec
		expect(JSON.parse(localStorage.getItem("chesscards:expanded-decks")).sort()).toEqual(["Ch1", "Course", "Sec"]);
		page.close();
	})

	it("moves a deck by dragging: inside a deck, beside one, never into a marketplace deck", async () => {
		const page = await open();
		page.rowEl("Course").querySelector(".expander").click();
		await tick();
		// rows 20px high, stacked: the pointer's place picks the row and its part
		const rows = page.shown();
		for (const [index, id] of rows.entries()) {
			page.rowEl(id).getBoundingClientRect = () => ({ top: index * 20, bottom: index * 20 + 20, height: 20, left: 0, right: 500 });
		}
		document.elementFromPoint = (x, y) => page.rowEl(rows[Math.floor(y / 20)])?.querySelector("td") ?? null;
		const drag = async (id, y) => {
			const at = rows.indexOf(id) * 20 + 10;
			page.rowEl(id).dispatchEvent(new MouseEvent("mousedown", { button: 0, clientX: 10, clientY: at, bubbles: true }));
			window.dispatchEvent(new MouseEvent("mousemove", { clientX: 10, clientY: at + 8 }));
			window.dispatchEvent(new MouseEvent("mousemove", { clientX: 10, clientY: y }));
			flushSync();
			const ghost = page.target.querySelector(".drag-ghost")?.textContent.trim();
			window.dispatchEvent(new MouseEvent("mouseup", {}));
			await page.settle();
			return ghost;
		}

		// Empty dropped in the middle of Ch1: inside it
		expect(await drag("Empty", rows.indexOf("Ch1") * 20 + 10)).toBe("Empty → Ch1");
		expect(remote.moveDeck).toHaveBeenLastCalledWith({ id: "Empty", parentId: "Ch1", index: null });
		// in the top quarter of Ch2: before it, among Course's decks
		await drag("Empty", rows.indexOf("Ch2") * 20 + 2);
		expect(remote.moveDeck).toHaveBeenLastCalledWith({ id: "Empty", parentId: "Course", index: 1 });
		// in the bottom quarter of the open Course: the first deck inside it
		await drag("Empty", rows.indexOf("Course") * 20 + 18);
		expect(remote.moveDeck).toHaveBeenLastCalledWith({ id: "Empty", parentId: "Course", index: 0 });
		// a top-level row's top: at the top of the list, before it
		await drag("Ch1", rows.indexOf("Taken") * 20 + 2);
		expect(remote.moveDeck).toHaveBeenLastCalledWith({ id: "Ch1", parentId: null, index: 2 });
		// the middle of a marketplace deck is beside it, never inside
		await drag("Empty", rows.indexOf("Taken") * 20 + 12);
		expect(remote.moveDeck).toHaveBeenLastCalledWith({ id: "Empty", parentId: null, index: 2 });
		// into itself, or what is inside it: nothing happens
		const calls = remote.moveDeck.mock.calls.length;
		await drag("Course", rows.indexOf("Ch1") * 20 + 10);
		expect(remote.moveDeck.mock.calls.length).toBe(calls);
		page.close();
	})

	it("draws one line for a gap between two rows, in as far as the level the deck would land at", async () => {
		const page = await open();
		page.rowEl("Course").querySelector(".expander").click();
		await tick();
		const rows = page.shown();
		for (const [index, id] of rows.entries()) {
			page.rowEl(id).getBoundingClientRect = () => ({ top: index * 20, bottom: index * 20 + 20, height: 20, left: 0, right: 500 });
		}
		document.elementFromPoint = (x, y) => page.rowEl(rows[Math.floor(y / 20)])?.querySelector("td") ?? null;
		// the line while Taken is held at y: [the row it is drawn on, its side, its indent]
		const lineAt = y => {
			const at = rows.indexOf("Taken") * 20 + 10;
			page.rowEl("Taken").dispatchEvent(new MouseEvent("mousedown", { button: 0, clientX: 10, clientY: at, bubbles: true }));
			window.dispatchEvent(new MouseEvent("mousemove", { clientX: 10, clientY: at - 8 }));
			window.dispatchEvent(new MouseEvent("mousemove", { clientX: 10, clientY: y }));
			flushSync();
			const lines = [...page.target.querySelectorAll("tr.drop-line-above, tr.drop-line-below")]
				.map(tr => [tr.dataset.rowId, tr.classList.contains("drop-line-above") ? "above" : "below", tr.style.getPropertyValue("--drop-indent")]);
			window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
			window.dispatchEvent(new MouseEvent("mouseup", {}));
			flushSync();
			return lines;
		}
		const y = (id, part) => rows.indexOf(id) * 20 + part;
		// the bottom of Ch1 and the top of Ch2 are the same gap
		expect(lineAt(y("Ch1", 18))).toEqual([["Ch2", "above", "30px"]]);
		expect(lineAt(y("Ch2", 2))).toEqual([["Ch2", "above", "30px"]]);
		// the bottom of Ch2 lands inside Course, the top of Empty at the top level
		expect(lineAt(y("Ch2", 18))).toEqual([["Empty", "above", "30px"]]);
		expect(lineAt(y("Empty", 2))).toEqual([["Empty", "above", "4px"]]);
		// just under the open Course: its first deck, one level in
		expect(lineAt(y("Course", 18))).toEqual([["Ch1", "above", "30px"]]);
		page.close();
	})

	it("drops just under an open marketplace deck before it, not after all it holds", async () => {
		const page = await open();
		page.rowEl("Taken").querySelector(".expander").click();
		await tick();
		const rows = page.shown();
		for (const [index, id] of rows.entries()) {
			page.rowEl(id).getBoundingClientRect = () => ({ top: index * 20, bottom: index * 20 + 20, height: 20, left: 0, right: 500 });
		}
		document.elementFromPoint = (x, y) => page.rowEl(rows[Math.floor(y / 20)])?.querySelector("td") ?? null;
		const from = rows.indexOf("Empty") * 20 + 10;
		page.rowEl("Empty").dispatchEvent(new MouseEvent("mousedown", { button: 0, clientX: 10, clientY: from, bubbles: true }));
		window.dispatchEvent(new MouseEvent("mousemove", { clientX: 10, clientY: from + 8 }));
		window.dispatchEvent(new MouseEvent("mousemove", { clientX: 10, clientY: rows.indexOf("Taken") * 20 + 18 }));
		window.dispatchEvent(new MouseEvent("mouseup", {}));
		await page.settle();
		expect(remote.moveDeck).toHaveBeenLastCalledWith({ id: "Empty", parentId: null, index: 1 });
		page.close();
	})

	it("reads the counts again every 10 minutes while shown, and when the tab is shown again", async () => {
		const { invalidateAll } = await import("$app/navigation");
		invalidateAll.mockClear();
		let visibility = "visible";
		Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
		vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
		try {
			const page = await open();
			vi.advanceTimersByTime(10 * 60 * 1000 - 1);
			expect(invalidateAll).not.toHaveBeenCalled();
			vi.advanceTimersByTime(1);
			expect(invalidateAll).toHaveBeenCalledTimes(1);

			visibility = "hidden";
			document.dispatchEvent(new Event("visibilitychange"));
			vi.advanceTimersByTime(30 * 60 * 1000);
			expect(invalidateAll).toHaveBeenCalledTimes(1);

			visibility = "visible";
			document.dispatchEvent(new Event("visibilitychange"));
			expect(invalidateAll).toHaveBeenCalledTimes(2);

			page.close();
			vi.advanceTimersByTime(10 * 60 * 1000);
			document.dispatchEvent(new Event("visibilitychange"));
			expect(invalidateAll).toHaveBeenCalledTimes(2);
		} finally {
			vi.useRealTimers();
			delete document.visibilityState;
		}
	})
})
