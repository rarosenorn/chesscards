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
		backs: () => ["b", "c"].filter(id => [...target.querySelectorAll(".card-side")].some(side => !side.closest(".held") && side.textContent.includes(`back ${id}`))),
		held: () => target.querySelectorAll(".held").length,
		press: async n => { target.querySelectorAll("button.std-btn")[n].click(); await tick(); },
		close: () => { unmount(app); target.remove(); }
	};
}

describe("a marketplace deck's sample cards", () => {
	it("hide their backs until Show, one by one, holding their room; an article has nothing to show", async () => {
		const view = await open();
		expect([view.buttons(), view.backs()]).toEqual([["Show", "Show"], []]);
		expect(view.held()).toBe(2);
		await view.press(1);
		expect([view.buttons(), view.backs(), view.held()]).toEqual([["Show", "Hide"], ["c"], 1]);
		await view.press(1);
		expect([view.backs(), view.held()]).toEqual([[], 2]);
		view.close();
	});

	it("open, for an admin: every back there, no buttons", async () => {
		const view = await open({ open: true });
		expect([view.buttons(), view.backs()]).toEqual([[], ["b", "c"]]);
		view.close();
	});
});
