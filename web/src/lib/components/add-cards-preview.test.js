import { describe, it, expect, beforeAll, vi } from "vitest"
import { mount, unmount, tick } from "svelte"
import { reactiveProps } from "./move-ref-click.svelte.js"
import { sideToDoc } from "$lib/card-utils.js"

const forms = vi.hoisted(() => ({ submit: null }));
vi.mock("$app/forms", () => ({ enhance: (form, submit) => { forms.submit = submit; return { destroy() {} } } }));
vi.mock("$app/navigation", () => ({ beforeNavigate: () => {} }));
vi.mock("$app/environment", () => ({ browser: true }));
vi.mock("$app/state", () => ({ page: { url: new URL("http://localhost/my-flashcards/deck/add-cards"), params: { id: "deck" } } }));

const { default: AddCards } = await import("../../routes/(standard-layout)/my-flashcards/[id=uuid]/add-cards/+page.svelte");

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const deck = { id: "deck", name: "The deck", isMarketplace: false, ancestors: [], decks: [{ id: "deck", name: "The deck", position: 1, parent_id: null }], cards: [] };

beforeAll(() => {
	globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
	globalThis.AudioContext = class { constructor() { this.state = "running" } createBufferSource() { return { connect() {}, start() {} } } };
	Object.defineProperty(HTMLElement.prototype, "offsetParent", { configurable: true, get() { return this.parentNode } });
	Element.prototype.getAnimations ??= () => [];
	const lists = new WeakMap();
	SVGSVGElement.prototype.createSVGTransform ??= () => ({ setTranslate() {}, setScale() {}, setRotate() {} });
	if (!Object.getOwnPropertyDescriptor(SVGElement.prototype, "transform")) {
		Object.defineProperty(SVGElement.prototype, "transform", { get() {
			if (!lists.has(this)) { const items = []; lists.set(this, { baseVal: { get numberOfItems() { return items.length }, appendItem: t => (items.push(t), t), removeItem: i => items.splice(i, 1)[0], getItem: i => items[i], clear: () => { items.length = 0 } } }); }
			return lists.get(this);
		} });
	}
	document.elementFromPoint ??= () => null;
	Range.prototype.getClientRects ??= () => [];
	Range.prototype.getBoundingClientRect ??= () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 });
});

const settle = async () => { for (let i = 0; i < 6; i++) { await tick(); await new Promise(resolve => setTimeout(resolve)); } };

describe("Preview on the add-cards page", () => {
	it("shows the card as study does, its lines of moves playing, and Editor brings the editors back as they were; adding the card leaves it", async () => {
		const target = document.createElement("div");
		document.body.append(target);
		const app = mount(AddCards, { target, context: new Map([["deck", reactiveProps(deck)]]) });
		await settle();
		const [front, back] = [...target.querySelectorAll(".editor-wrap .text-area > .ProseMirror")].map(dom => dom.editor);
		front.commands.setContent(sideToDoc([
			{ type: "chessboards", content: [{ fen: START, moves: ["e4", "e5", "Nf3", "Nc6"], annotations: {}, orientation: "w" }] },
			{ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Or {3.Bc4 Bc5} and {3.Bc4 Bc5 ?}" }] }] } }
		]));
		back.commands.setContent(sideToDoc([{ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "The back" }] }] } }]));
		await settle();
		const button = label => [...target.querySelectorAll("button")].find(el => el.textContent.trim() === label);

		button("Preview").click();
		await settle();
		const card = target.querySelector(".flashcard");
		expect(card).not.toBeNull();
		expect(target.querySelector(".container").classList.contains("previewing")).toBe(true);
		expect([...card.querySelectorAll("[data-move-ref]")].map(el => el.textContent)).toEqual(["3.Bc4", "Bc5"]);
		expect(card.textContent).toContain("Or 3.Bc4 Bc5 and {3.Bc4 Bc5 ?}");
		expect(card.textContent).toContain("The back");
		// closed by study's row, as a new card has it: the grades for
		// show, Hide, Show and Edit working, with study's h and Space
		const row = () => target.querySelector(".flashcard .card-actions");
		const rowButton = label => [...row().querySelectorAll("button")].find(el => el.textContent.trim() === label);
		expect([...row().querySelectorAll(".eval-btn")].map(el => el.textContent.replace(/\s+/g, " ").trim())).toEqual(["1m Again", "6m Hard", "10m Good", "8d Easy"]);
		expect([...row().querySelectorAll(".eval-btn button")].every(el => el.inert)).toBe(true);
		expect([...row().querySelectorAll(".side-actions button")].map(el => [el.textContent, el.inert])).toEqual([["Hide", false], ["Edit", false]]);
		expect(row().querySelector(".deck-counts").textContent.replace(/\u200a/g, "")).toBe("1+0+0");
		rowButton("Hide").click();
		await settle();
		expect(target.querySelector(".flashcard").textContent).not.toContain("The back");
		expect([...row().querySelectorAll("button")].map(el => [el.textContent.trim(), el.inert])).toEqual([["Show", false]]);
		rowButton("Show").click();
		await settle();
		expect(target.querySelector(".flashcard").textContent).toContain("The back");
		window.dispatchEvent(new KeyboardEvent("keydown", { key: "h", bubbles: true }));
		await settle();
		expect(target.querySelector(".flashcard").textContent).not.toContain("The back");
		window.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
		await settle();
		expect(target.querySelector(".flashcard").textContent).toContain("The back");

		button("Editor").click();
		await settle();
		expect(target.querySelector(".flashcard")).toBeNull();
		expect(target.querySelector(".container").classList.contains("previewing")).toBe(false);
		expect(front.getText()).toContain("Or {3.Bc4 Bc5} and {3.Bc4 Bc5 ?}");

		button("Preview").click();
		await settle();
		window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true }));
		await settle();
		expect(target.querySelector(".flashcard")).toBeNull();
		expect(target.querySelector(".container").classList.contains("previewing")).toBe(false);
		unmount(app);
		target.remove();
	});
	it("no Deck choice when the deck has no decks inside; with some, a choice of where the cards go", async () => {
		const target = document.createElement("div");
		document.body.append(target);
		let app = mount(AddCards, { target, context: new Map([["deck", reactiveProps(deck)]]) });
		await settle();
		expect(target.querySelector(".subdeck-picker")).toBeNull();
		unmount(app);
		const withSub = { ...deck, decks: [...deck.decks, { id: "sub", name: "Sub", position: 1, parent_id: "deck" }] };
		app = mount(AddCards, { target, context: new Map([["deck", reactiveProps(withSub)]]) });
		await settle();
		const select = target.querySelector(".subdeck-picker select");
		expect([select.value, [...select.options].map(option => option.textContent.trim())]).toEqual(["deck", ["The deck", "Sub"]]);
		unmount(app);
		target.remove();
	});
	it("leaves h and Space to the Deck picker while the preview is up", async () => {
		const target = document.createElement("div");
		document.body.append(target);
		const withSub = { ...deck, decks: [...deck.decks, { id: "sub", name: "Sub", position: 1, parent_id: "deck" }] };
		const app = mount(AddCards, { target, context: new Map([["deck", reactiveProps(withSub)]]) });
		await settle();
		const [front, back] = [...target.querySelectorAll(".editor-wrap .text-area > .ProseMirror")].map(dom => dom.editor);
		front.commands.setContent(sideToDoc([{ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "The front" }] }] } }]));
		back.commands.setContent(sideToDoc([{ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "The back" }] }] } }]));
		await settle();
		[...target.querySelectorAll("button")].find(el => el.textContent.trim() === "Preview").click();
		await settle();
		const select = target.querySelector(".subdeck-picker select");
		select.focus();
		select.dispatchEvent(new KeyboardEvent("keydown", { key: "h", bubbles: true }));
		await settle();
		expect(target.querySelector(".flashcard").textContent).toContain("The back");
		unmount(app);
		target.remove();
	});
	it("goes to the preview on Ctrl+E and back on E alone, the caret back where it was", async () => {
		const target = document.createElement("div");
		document.body.append(target);
		const app = mount(AddCards, { target, context: new Map([["deck", reactiveProps(deck)]]) });
		await settle();
		const [, back] = [...target.querySelectorAll(".editor-wrap .text-area > .ProseMirror")].map(dom => dom.editor);
		back.commands.setContent(sideToDoc([{ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "The back" }] }] } }]));
		back.commands.focus(4);
		await settle();
		const ctrlE = () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "e", ctrlKey: true, bubbles: true, cancelable: true }));
		const pressE = () => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "e", bubbles: true, cancelable: true }));

		ctrlE();
		await settle();
		ctrlE();
		await settle();
		expect(target.querySelector(".flashcard")).not.toBeNull();
		pressE();
		await settle();
		expect(target.querySelector(".flashcard")).toBeNull();
		for (let i = 0; i < 40 && document.activeElement !== back.view.dom; i++) await settle();
		expect(document.activeElement).toBe(back.view.dom);
		expect(back.state.selection.from).toBe(4);
		unmount(app);
		target.remove();
	});
	it("goes back to the editor on E and on the row's Edit, an article's preview on E too", async () => {
		const target = document.createElement("div");
		document.body.append(target);
		const app = mount(AddCards, { target, context: new Map([["deck", reactiveProps(deck)]]) });
		await settle();
		const press = async label => { [...target.querySelectorAll("button")].find(el => el.textContent.trim().startsWith(label)).click(); await settle(); };
		const previewing = () => target.querySelector(".container").classList.contains("previewing");
		const e = async () => {
			const event = new KeyboardEvent("keydown", { key: "e", bubbles: true, cancelable: true });
			document.body.dispatchEvent(event);
			await settle();
			return event.defaultPrevented;
		};
		await press("Basic");
		expect(await e()).toBe(false);
		expect(previewing()).toBe(false);
		await press("Preview");
		expect(previewing()).toBe(true);
		expect(await e()).toBe(true);
		expect(previewing()).toBe(false);
		await press("Preview");
		target.querySelector(".side-actions button:last-child").click();
		await settle();
		expect(previewing()).toBe(false);
		await press("Article");
		await press("Preview");
		await e();
		expect(previewing()).toBe(false);
		await press("Basic");
		unmount(app);
		target.remove();
	});
	it("puts the caret back in the front when the type is Article, the back hidden", async () => {
		const target = document.createElement("div");
		document.body.append(target);
		const app = mount(AddCards, { target, context: new Map([["deck", reactiveProps(deck)]]) });
		await settle();
		const [front, back] = [...target.querySelectorAll(".editor-wrap .text-area > .ProseMirror")].map(dom => dom.editor);
		back.commands.focus();
		await settle();
		[...target.querySelectorAll("button")].find(el => el.textContent.trim().startsWith("Article")).click();
		await settle();
		const ctrlE = () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "e", ctrlKey: true, bubbles: true, cancelable: true }));
		const pressE = () => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "e", bubbles: true, cancelable: true }));
		ctrlE();
		await settle();
		pressE();
		for (let i = 0; i < 40 && document.activeElement !== front.view.dom; i++) await settle();
		expect(document.activeElement).toBe(front.view.dom);
		unmount(app);
		target.remove();
	});
});

describe("Add card", () => {
	it("pressed again while the card is being saved does not add it twice", async () => {
		const target = document.createElement("div");
		document.body.append(target);
		const shared = reactiveProps({ ...deck, cards: [] });
		const app = mount(AddCards, { target, context: new Map([["deck", shared]]) });
		await settle();
		const front = target.querySelector(".editor-wrap .text-area > .ProseMirror").editor;
		const write = async words => { front.commands.setContent(sideToDoc([{ type: "text", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] } }])); await settle(); };
		const press = () => { const cancel = vi.fn(); return { cancel, done: forms.submit({ formData: new FormData(), cancel }) }; };
		const answer = { result: { type: "success", data: { card: { id: "n1", front: [], back: [] } } }, update: async () => {} };

		await write("The front");
		const first = press(), again = press();
		expect([first, again].map(({ cancel }) => cancel.mock.calls.length)).toEqual([0, 1]);
		await first.done(answer);
		await write("The next");
		// one that could not be saved can be tried again
		const next = press();
		expect(next.cancel).not.toHaveBeenCalled();
		await next.done({ result: { type: "error" }, update: async () => {} });
		expect(press().cancel).not.toHaveBeenCalled();
		expect(shared.cards).toHaveLength(1);
		unmount(app);
		target.remove();
	});
});
