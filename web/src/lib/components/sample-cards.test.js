import { describe, it, expect, vi } from "vitest"
import { mount, unmount, tick } from "svelte"

vi.mock("$lib/sounds.js", () => ({ playMoveSound: () => {} }));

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
		sections: () => [...target.querySelectorAll("section")],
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

	it("Space turns the card in the middle of the window, back and forth, and scrolls where that is an article or no card", async () => {
		const view = await open();
		const space = async (target = document.body) => {
			const event = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true });
			target.dispatchEvent(event);
			await tick();
			return event.defaultPrevented;
		};
		// the cards 500px each, the page scrolled so the nth is in the middle
		const scrollTo = async n => {
			view.sections().forEach((section, i) => {
				section.getBoundingClientRect = () => ({ top: window.innerHeight / 2 - 250 + (i - n) * 500, bottom: window.innerHeight / 2 + 250 + (i - n) * 500 });
			});
			window.dispatchEvent(new Event("scroll"));
			await tick();
		};
		await scrollTo(1);
		expect([await space(), view.backs()]).toEqual([true, ["b"]]);
		expect([await space(), view.backs()]).toEqual([true, []]);
		await scrollTo(2);
		expect([await space(), view.backs()]).toEqual([true, ["c"]]);
		// a button the keyboard is on is pressed as ever
		expect([await space(view.sections()[1].querySelector("button")), view.backs()]).toEqual([false, ["c"]]);
		await scrollTo(0);
		expect(await space()).toBe(false);
		await scrollTo(-3);
		expect(await space()).toBe(false);
		view.close();
	});

	it("open, for an admin: every back there, no buttons", async () => {
		const view = await open({ open: true });
		expect([view.buttons(), view.backs()]).toEqual([[], ["b", "c"]]);
		view.close();
	});
});
