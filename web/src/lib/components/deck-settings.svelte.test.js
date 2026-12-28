import { describe, it, expect, vi, beforeEach } from "vitest"
import { mount, unmount, flushSync } from "svelte"

// The settings a deck and the user have alike: each shows its own value, and
// a button under it writes that to the decks below
const forms = vi.hoisted(() => ({ submits: [] }));
vi.mock("$app/forms", () => ({ enhance: (form, submit) => { forms.submits.push({ form, submit }); return { destroy() {} } } }));

const { default: DeckSettings } = await import("./DeckSettings.svelte");

const SETTINGS = { reviewsInOrder: false, inOrder: true, retention: 0.9, tacticLadder: [14, 60, 180] };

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
		button: name => section(name).querySelector("button[name=overwrite]"),
		buttons: () => [...target.querySelectorAll("button[name=overwrite]")].map(b => [b.textContent.trim(), b.disabled]),
		close: () => { unmount(app); target.remove() }
	};
}

describe("the settings of a deck", () => {
	beforeEach(() => forms.submits.length = 0);

	it("are all there with their own values, on a deck without subdecks too, where the buttons are disabled", () => {
		const view = open({});
		expect(view.headings()).toEqual(["Review order", "Subdeck progression", "Desired retention", "Tactic cards"]);
		expect(view.chosen("Review order")).toBe("Random");
		expect(view.chosen("Subdeck progression")).toBe("Progression");
		expect(view.section("Desired retention").querySelector("input").value).toBe("90.0");
		expect(view.section("Tactic cards").querySelector("input").value).toBe("14, 60, 180");
		expect(view.buttons()).toEqual(Array(4).fill(["Overwrite in subdecks", true]));
		view.close();
	});

	it("can overwrite the subdecks', the tactic days only where some are the user's own", () => {
		const held = open({}, { subdecks: true });
		expect(held.buttons().map(([, disabled]) => disabled)).toEqual([false, false, false, true]);
		held.close();
		const mixed = open({}, { subdecks: true, ownSubdecks: true });
		expect(mixed.buttons().map(([, disabled]) => disabled)).toEqual([false, false, false, false]);
		mixed.close();
	});

	it("in the user's Settings overwrite in all decks", () => {
		const view = open({}, { everywhere: true });
		expect(view.buttons()).toEqual(Array(4).fill(["Overwrite in all decks", false]));
		view.close();
	});

	it("on a marketplace deck only say the tactic days, which are its author's", () => {
		const view = open({}, { taken: true, subdecks: true });
		expect(view.section("Tactic cards").textContent.replace(/\s+/g, " ")).toContain("after 14, 60 and 180 days");
		expect(view.section("Tactic cards").querySelector("form, button")).toBe(null);
		expect(view.buttons()).toHaveLength(3);
		view.close();
	});

	it("the button sends its own setting's form, with what it shows", () => {
		const view = open({}, { subdecks: true, ownSubdecks: true });
		for (const [name, action, field, value] of [
			["Review order", "?/reviewsInOrder", "value", "mixed"], ["Subdeck progression", "?/inOrder", "value", "in-order"],
			["Desired retention", "?/retention", "retention", "90.0"], ["Tactic cards", "?/tacticLadder", "ladder", "14, 60, 180"]
		]) {
			const button = view.button(name);
			expect(button.form.getAttribute("action")).toBe(action);
			expect(new FormData(button.form).get(field)).toBe(value);
			expect(new FormData(button.form).has("overwrite")).toBe(false);
		}
		view.close();
	});

	it("say so once overwritten, or what was refused, under that setting only", () => {
		const view = open({}, { subdecks: true });
		view.props.form = { setting: "retention", overwritten: true };
		flushSync();
		expect(view.section("Desired retention").textContent).toContain("All subdecks have this now.");
		expect(view.section("Review order").textContent).not.toContain("All subdecks");
		view.props.form = { setting: "tacticLadder", settingErrors: ["Whole days"] };
		flushSync();
		expect(view.section("Tactic cards").querySelector("li").textContent).toBe("Whole days");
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
		expect(at90).toMatch(/^Pressing Good every time: 10m, /);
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
		view.props.settings = { reviewsInOrder: true, inOrder: false, retention: 0.85, tacticLadder: [3, 10] };
		flushSync();
		expect(view.chosen("Review order")).toBe("In order");
		expect(view.chosen("Subdeck progression")).toBe("Open");
		expect(view.section("Desired retention").querySelector("input").value).toBe("85.0");
		expect(view.section("Tactic cards").querySelector("input").value).toBe("3, 10");
		view.close();
	});

	it("show the tactic days as saved, even when what was typed changes nothing", async () => {
		const view = open({});
		const field = view.section("Tactic cards").querySelector("input");
		field.value = "14 60 180";
		field.dispatchEvent(new Event("input", { bubbles: true }));
		flushSync();
		const { submit } = forms.submits.find(entry => entry.form === field.form);
		await submit()({ result: { type: "success" }, update: async () => {} });
		flushSync();
		expect(field.value).toBe("14, 60, 180");
		view.close();
	});
});
