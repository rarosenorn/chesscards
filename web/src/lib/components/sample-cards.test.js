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
		backs: () => ["b", "c"].filter(id => [...target.querySelectorAll(".card-side")].some(side => side.textContent.includes(`back ${id}`))),
		press: async n => { target.querySelectorAll("button.std-btn")[n].click(); await tick(); },
		close: () => { unmount(app); target.remove(); }
	};
}

describe("a marketplace deck's sample cards", () => {
	it("hide their backs until Show, one by one; an article has nothing to show", async () => {
		const view = await open();
		expect([view.buttons(), view.backs()]).toEqual([["Show", "Show"], []]);
		await view.press(1);
		expect([view.buttons(), view.backs()]).toEqual([["Show", "Hide"], ["c"]]);
		await view.press(1);
		expect(view.backs()).toEqual([]);
		view.close();
	});

	it("study's keys, on the card in the middle of the window: Space shows, then goes on; H hides; an article it scrolls to its end, then goes on", async () => {
		window.matchMedia ??= () => ({ matches: true });
		const view = await open();
		const went = [];
		view.sections().forEach((section, i) => { section.scrollIntoView = () => went.push(i); });
		const key = async (key, target = document.body) => {
			const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
			target.dispatchEvent(event);
			await tick();
			return event.defaultPrevented;
		};
		// the cards 500px each, the page scrolled so the nth is in the middle
		const scrollTo = async n => {
			view.sections().forEach((section, i) => {
				section.getBoundingClientRect = () => ({ height: 500, top: window.innerHeight / 2 - 250 + (i - n) * 500, bottom: window.innerHeight / 2 + 250 + (i - n) * 500 });
			});
			window.dispatchEvent(new Event("scroll"));
			await tick();
		};
		await scrollTo(1);
		expect([await key(" "), view.backs(), went]).toEqual([true, ["b"], []]);
		expect([await key(" "), view.backs(), went]).toEqual([true, ["b"], [2]]);
		await key("h");
		expect(view.backs()).toEqual([]);
		// a button the keyboard is on is pressed as ever
		expect([await key(" ", view.sections()[1].querySelector("button")), view.backs()]).toEqual([false, []]);
		// the last card has none after it
		await scrollTo(2);
		await key(" ");
		expect([await key(" "), view.backs(), went]).toEqual([true, ["c"], [2]]);
		// an article: on to the next card, but down to its end first while
		// that is below the window
		const scrolled = [];
		window.scrollBy = ({ top }) => scrolled.push(top);
		await scrollTo(0);
		expect([await key(" "), went]).toEqual([true, [2, 1]]);
		view.sections()[0].getBoundingClientRect = () => ({ height: 5000, top: 0, bottom: 5000 });
		await key(" ");
		view.sections()[0].getBoundingClientRect = () => ({ height: 5000, top: -4000, bottom: window.innerHeight + 100 });
		await key(" ");
		expect([scrolled, went]).toEqual([[window.innerHeight * 0.85, 116], [2, 1]]);
		// not down at the cards yet: the page's own
		await scrollTo(-3);
		expect(await key(" ")).toBe(false);
		view.close();
	});

	it("shown, a card has Next and Hide, the last one Hide alone, each with its key", async () => {
		window.matchMedia ??= () => ({ matches: true });
		const view = await open();
		const went = [];
		view.sections().forEach((section, i) => { section.scrollIntoView = () => went.push(i); });
		const titles = () => [...view.sections()[1].querySelectorAll("button.std-btn")].map(button => button.title);
		expect(titles()).toEqual(["Shortcut key: Space"]);
		await view.press(0);
		expect([view.buttons(), titles()]).toEqual([["Next", "Hide", "Show"], ["Shortcut key: Space", "Shortcut key: h"]]);
		await view.press(0);
		expect([view.backs(), went]).toEqual([["b"], [2]]);
		await view.press(1);
		expect([view.buttons(), view.backs()]).toEqual([["Show", "Show"], []]);
		view.close();
	});

	it("open, for an admin: every back there, no buttons", async () => {
		const view = await open({ open: true });
		expect([view.buttons(), view.backs()]).toEqual([[], ["b", "c"]]);
		view.close();
	});
});
