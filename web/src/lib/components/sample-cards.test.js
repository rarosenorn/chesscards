import { describe, it, expect, vi } from "vitest"
import { mount, unmount, tick } from "svelte"

vi.mock("$app/state", () => ({ page: { url: new URL("http://localhost/"), data: {} }, navigating: { to: null } }));
const { default: SampleCards } = await import("./SampleCards.svelte");

const side = text => [{ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] } }];
const card = (id, card_type = "basic") => ({ id, card_type, front: side(`front ${id}`), back: card_type === "article" ? null : side(`back ${id}`) });
const cards = [card("a", "article"), card("b"), card("c")];

const open = async props => {
	const target = document.createElement("div");
	document.body.append(target);
	const app = mount(SampleCards, { target, props: { cards, ...props } });
	await tick();
	return {
		buttons: () => [...target.querySelectorAll("button.std-btn")].map(button => button.textContent.trim()),
		backs: () => ["b", "c"].filter(id => target.textContent.includes(`back ${id}`)),
		press: async n => { target.querySelectorAll("button.std-btn")[n].click(); await tick(); },
		close: () => { unmount(app); target.remove(); }
	};
}

describe("a marketplace deck's sample cards", () => {
	it("hide their backs until Show, one by one; an article has nothing to show", async () => {
		const view = await open();
		expect([view.buttons(), view.backs()]).toEqual([["Show all", "Show", "Show"], []]);
		await view.press(2);
		expect([view.buttons(), view.backs()]).toEqual([["Show all", "Show", "Hide"], ["c"]]);
		await view.press(2);
		expect(view.backs()).toEqual([]);
		view.close();
	});

	it("Show all shows the rest, then is Hide all; hiding one makes it Show all again", async () => {
		const view = await open();
		await view.press(1);
		await view.press(0);
		expect([view.buttons(), view.backs()]).toEqual([["Hide all", "Hide", "Hide"], ["b", "c"]]);
		await view.press(1);
		expect(view.buttons()[0]).toBe("Show all");
		await view.press(0);
		await view.press(0);
		expect(view.backs()).toEqual([]);
		view.close();
	});

	it("open, for an admin: every back there, no buttons", async () => {
		const view = await open({ open: true });
		expect([view.buttons(), view.backs()]).toEqual([[], ["b", "c"]]);
		view.close();
	});
});
