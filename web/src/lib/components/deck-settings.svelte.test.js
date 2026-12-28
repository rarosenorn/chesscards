import { describe, it, expect, vi, beforeEach } from "vitest"
import { mount, unmount, flushSync } from "svelte"

// The settings a deck and the user have alike: each shows its own value, and
// a button under it writes that to the decks below
const forms = vi.hoisted(() => ({ submits: [] }));
vi.mock("$app/forms", () => ({ enhance: (form, submit) => { forms.submits.push({ form, submit }); return { destroy() {} } } }));

const modals = vi.hoisted(() => ({ confirmModal: vi.fn() }));
vi.mock("$lib/modals.svelte.js", () => modals);

const { default: DeckSettings } = await import("./DeckSettings.svelte");

const SETTINGS = { reviewsInOrder: false, inOrder: true, retention: 0.9, puzzleLadder: [14, 60, 180] };

const open = (settings, options = {}) => {
	const target = document.createElement("div");
	document.body.append(target);
	const props = $state({ settings: { ...SETTINGS, ...settings }, form: null, fsrsParameters: null, ...options });
	const app = mount(DeckSettings, { target, props });
	flushSync();
	const section = name => [...target.querySelectorAll("section")].find(s => s.querySelector("h3").textContent === name);
	return {
		props, section,
		headings: () => [...target.querySelectorAll("h3")].map(h => h.textContent),
		chosen: name => section(name).querySelector(".radio-choice:has(input:checked)").textContent.trim(),
		button: name => section(name).querySelector(".overwrite-row button"),
		buttons: () => [...target.querySelectorAll(".overwrite-row button")].map(b => [b.textContent.trim(), b.disabled]),
		close: () => { unmount(app); target.remove() }
	};
}

describe("the settings of a deck", () => {
	beforeEach(() => forms.submits.length = 0);

	it("are all there with their own values, on a deck without subdecks too, where the buttons are disabled", () => {
		const view = open({});
		expect(view.headings()).toEqual(["Review order", "Subdeck progression", "Desired retention", "Puzzle card intervals"]);
		expect(view.chosen("Review order")).toBe("Random");
		expect(view.chosen("Subdeck progression")).toBe("Progression");
		expect(view.section("Desired retention").querySelector("input").value).toBe("90.0");
		expect(view.section("Puzzle card intervals").querySelector("input").value).toBe("14, 60, 180");
		expect(view.buttons()).toEqual(Array(4).fill(["Overwrite in subdecks", true]));
		view.close();
	});

	it("are each explained in full from the title, until Escape or a press elsewhere", () => {
		const view = open({});
		const [first, second] = ["Review order", "Subdeck progression"].map(name => view.section(name));
		const shown = section => section.querySelector(".explanation")?.textContent ?? null;
		const press = el => { el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); el.click(); flushSync(); };
		expect(shown(first)).toBe(null);
		press(first.querySelector("h3 button"));
		expect(shown(first)).toContain("New cards are always shown in order");
		press(first.querySelector(".explanation"));
		expect(shown(first)).not.toBe(null);
		press(second.querySelector("h3 button"));
		expect([shown(first), shown(second) !== null]).toEqual([null, true]);
		window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
		flushSync();
		expect(shown(second)).toBe(null);
		press(first.querySelector("h3 button"));
		press(first.querySelector("h3 button"));
		expect(shown(first)).toBe(null);
		view.close();
	});

	it("can overwrite the subdecks'", () => {
		const view = open({}, { subdecks: true });
		expect(view.buttons().map(([, disabled]) => disabled)).toEqual([false, false, false, false]);
		view.close();
	});

	it("in the user's Settings overwrite in all decks", () => {
		const view = open({}, { everywhere: true });
		expect(view.buttons()).toEqual(Array(4).fill(["Overwrite in all decks", false]));
		view.close();
	});

	it("on a marketplace deck are all the studier's own to change", () => {
		const view = open({}, { taken: true, subdecks: true });
		view.section("Puzzle card intervals").querySelector("h3 button").click();
		flushSync();
		expect(view.section("Puzzle card intervals").textContent).toContain("it starts as the author's");
		expect(view.section("Puzzle card intervals").querySelector("input").value).toBe("14, 60, 180");
		expect(view.buttons()).toHaveLength(4);
		view.close();
	});

	it("the button asks, then sends its own setting's form, with what it shows", async () => {
		const view = open({}, { subdecks: true });
		for (const [name, action, field, value, shown] of [
			["Review order", "?/reviewsInOrder", "value", "mixed", "Random"], ["Subdeck progression", "?/inOrder", "value", "in-order", "Progression"],
			["Desired retention", "?/retention", "retention", "90.0", "90.0%"], ["Puzzle card intervals", "?/puzzleLadder", "ladder", "14, 60, 180", "14, 60, 180"]
		]) {
			const button = view.button(name);
			expect(button.form.getAttribute("action")).toBe(action);
			expect(new FormData(button.form).get(field)).toBe(value);
			// pressed, it says so in what is sent; Enter in the field sends the form alone
			const { submit } = forms.submits.find(entry => entry.form === button.form);
			const sent = () => { const formData = new FormData(button.form); submit({ formData }); return formData.has("overwrite"); };
			const presses = [];
			button.form.requestSubmit = () => presses.push(sent());
			modals.confirmModal.mockResolvedValueOnce(false);
			button.click();
			await new Promise(resolve => setTimeout(resolve));
			expect(presses).toEqual([]);
			modals.confirmModal.mockResolvedValueOnce(true);
			button.click();
			await new Promise(resolve => setTimeout(resolve));
			expect(modals.confirmModal.mock.lastCall[0].message).toBe(`Are you sure you want to set ${name.toLowerCase()} to ${shown.toLowerCase()} in all subdecks?`);
			expect(presses).toEqual([true]);
			expect(sent()).toBe(false);
			expect([...button.form.elements].filter(el => el.type === "submit").map(el => el.textContent))
				.toEqual(name === "Puzzle card intervals" ? ["Save"] : []);
		}
		view.close();
	});

	it("say so once overwritten, or what was refused, under that setting only", () => {
		const view = open({}, { subdecks: true });
		view.props.form = { setting: "retention", overwritten: true };
		flushSync();
		expect(view.section("Desired retention").textContent).toContain("All subdecks have this now.");
		expect(view.section("Review order").textContent).not.toContain("All subdecks");
		view.props.form = { setting: "puzzleLadder", settingErrors: ["Whole days"] };
		flushSync();
		expect(view.section("Puzzle card intervals").querySelector("li").textContent).toBe("Whole days");
		expect(view.section("Desired retention").querySelector("li")).toBe(null);
		view.close();
	});

	it("show the intervals as the retention is typed, settle it to one decimal, and save it when changed", () => {
		const view = open({});
		const section = view.section("Desired retention");
		const [input, form] = [section.querySelector("input"), section.querySelector("form")];
		const type = (value, event) => { input.value = value; input.dispatchEvent(new Event(event, { bubbles: true })); flushSync(); };
		form.requestSubmit = vi.fn();
		const at90 = section.querySelector(".intervals").textContent;
		expect(section.querySelector(".intervals td").textContent).toBe("10m");
		type("80", "input");
		expect(section.querySelector(".intervals").textContent).not.toBe(at90);
		type("80", "change");
		expect(form.requestSubmit).toHaveBeenCalled();
		expect(new FormData(form).get("retention")).toBe("80.0");
		type("80.55", "input");
		expect(section.querySelector(".intervals")).toBe(null);
		view.close();
	});

	it("show the next deck's when the switcher turns the page to it", () => {
		const view = open({});
		view.props.settings = { reviewsInOrder: true, inOrder: false, retention: 0.85, puzzleLadder: [3, 10] };
		flushSync();
		expect(view.chosen("Review order")).toBe("In order");
		expect(view.chosen("Subdeck progression")).toBe("Open");
		expect(view.section("Desired retention").querySelector("input").value).toBe("85.0");
		expect(view.section("Puzzle card intervals").querySelector("input").value).toBe("3, 10");
		view.close();
	});

	it("show the puzzle days as saved, even when what was typed changes nothing", async () => {
		const view = open({});
		const field = view.section("Puzzle card intervals").querySelector("input");
		field.value = "14 60 180";
		field.dispatchEvent(new Event("input", { bubbles: true }));
		flushSync();
		const { submit } = forms.submits.find(entry => entry.form === field.form);
		await submit({ formData: new FormData(field.form) })({ result: { type: "success" }, update: async () => {} });
		flushSync();
		expect(field.value).toBe("14, 60, 180");
		view.close();
	});
});
