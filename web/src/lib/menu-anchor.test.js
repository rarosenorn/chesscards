import { describe, it, expect, afterEach } from "vitest"
import { stayWith } from "./menu-anchor.js"

// jsdom lays nothing out: each box says where it is
const at = (el, rect) => { el.getBoundingClientRect = () => ({ ...rect, right: rect.left + 10, bottom: rect.top + 10 }) };

describe("a menu staying with what it was opened on", () => {
	afterEach(() => { document.body.innerHTML = "" });

	it("on the page, is placed in the page where it was opened, so it moves with the page however it scrolls", () => {
		const anchor = document.createElement("div");
		const menu = document.createElement("div");
		document.body.append(anchor, menu);
		at(anchor, { left: 300, top: 500 });
		// the page scrolled 1000px down: a menu at the page's top left shows 1000px above the window
		menu.getBoundingClientRect = () => ({ left: parseFloat(menu.style.left) + 20, top: parseFloat(menu.style.top) - 1000 });
		const placed = stayWith(menu, { anchor, x: 310, y: 515 });
		expect(menu.style.position).toBe("absolute");
		expect(menu.style.left).toBe("290px");
		expect(menu.style.top).toBe("1515px");
		placed.destroy();
	})

	it("in a list that scrolls, is pinned to the window and follows the list, out of sight once its row is", () => {
		const list = document.createElement("div");
		list.style.overflowY = "auto";
		const anchor = document.createElement("div");
		list.append(anchor);
		const menu = document.createElement("div");
		document.body.append(list, menu);
		at(list, { left: 0, top: 100 });
		list.getBoundingClientRect = () => ({ left: 0, top: 100, right: 600, bottom: 400 });
		at(anchor, { left: 300, top: 200 });
		const placed = stayWith(menu, { anchor, x: 310, y: 205 });
		expect(menu.style.position).toBe("fixed");
		expect([menu.style.left, menu.style.top]).toEqual(["310px", "205px"]);
		at(anchor, { left: 300, top: 150 });
		list.dispatchEvent(new Event("scroll"));
		expect(menu.style.top).toBe("155px");
		expect(menu.style.visibility).toBe("");
		at(anchor, { left: 300, top: 60 });
		list.dispatchEvent(new Event("scroll"));
		expect(menu.style.visibility).toBe("hidden");
		placed.destroy();
	})
})
