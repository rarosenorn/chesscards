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

	it("Space is for the card above when the middle of the window is in a gap, for the card tabbed into, and over a board's own buttons; H hides as h does", async () => {
		window.matchMedia ??= () => ({ matches: true });
		const view = await open();
		const key = async (key, target = document.body, more = {}) => {
			const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...more });
			target.dispatchEvent(event);
			await tick();
			return event.defaultPrevented;
		};
		const middle = window.innerHeight / 2;
		[[-900, -400], [-380, -10], [10, 400]].forEach(([top, bottom], i) => {
			view.sections()[i].getBoundingClientRect = () => ({ height: bottom - top, top: middle + top, bottom: middle + bottom });
		});
		window.dispatchEvent(new Event("scroll"));
		expect([await key(" "), view.backs()]).toEqual([true, ["b"]]);
		await key("H", document.body, { shiftKey: true });
		expect(view.backs()).toEqual([]);

		view.sections()[2].querySelector("button").focus();
		await key(" ");
		expect(view.backs()).toEqual(["c"]);

		// a move clicked keeps the focus; Space is the card's all the same
		const board = document.createElement("div");
		board.className = "board-wrapper";
		const move = board.appendChild(document.createElement("button"));
		view.sections()[1].append(board);
		move.focus();
		expect([await key(" ", move), view.backs()]).toEqual([true, ["b", "c"]]);

		// scrolled past, its board gives the keyboard up, and is marked idle
		board.getBoundingClientRect = () => ({ top: -500, bottom: -100 });
		[[-1300, -900], [-880, -100], [-50, 400]].forEach(([top, bottom], i) => {
			view.sections()[i].getBoundingClientRect = () => ({ height: bottom - top, top: middle + top, bottom: middle + bottom });
		});
		window.dispatchEvent(new Event("scroll"));
		await tick();
		expect(document.activeElement).toBe(document.body);
		expect(view.sections().map(section => section.matches("[data-boards-idle]"))).toEqual([true, true, false]);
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

	it("an article's contents entry clicked gives the focus up, so Space scrolls on; one pressed by key keeps it", async () => {
		const heading = text => ({ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text }] });
		const article = { ...card("a", "article"), front: [{ type: "text", content: { type: "doc", content: ["One", "Two", "Three"].map(heading) } }] };
		const view = await open({ cards: [article, card("b")] });
		const entry = view.sections()[0].querySelectorAll("nav button")[1];
		const went = [];
		view.sections()[0].querySelectorAll(".text-block > h2").forEach((el, i) => { el.scrollIntoView = () => went.push(i); });
		const click = detail => {
			entry.focus();
			entry.dispatchEvent(new MouseEvent("click", { bubbles: true, detail }));
		};
		click(1);
		expect([went, document.activeElement]).toEqual([[1], document.body]);
		click(0);
		expect([went, document.activeElement]).toEqual([[1, 1], entry]);
		view.close();
	});

	it("open, for an admin: every back there, no buttons", async () => {
		const view = await open({ open: true });
		expect([view.buttons(), view.backs()]).toEqual([[], ["b", "c"]]);
		view.close();
	});
});
