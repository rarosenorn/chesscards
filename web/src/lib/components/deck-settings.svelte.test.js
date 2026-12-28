import { describe, it, expect, vi, beforeEach } from "vitest"
import { mount, unmount, flushSync } from "svelte"

// The settings a deck and the user have alike: each shows its own value, and
// a button under them writes the ones ticked to the decks below
const forms = vi.hoisted(() => ({ submits: [] }));
vi.mock("$app/forms", () => ({ enhance: (form, submit) => { forms.submits.push({ form, submit }); return { destroy() {} } } }));

const modals = vi.hoisted(() => ({ confirmModal: vi.fn() }));
vi.mock("$lib/modals.svelte.js", () => modals);

const { default: DeckSettings } = await import("./DeckSettings.svelte");
const { default: ModalBody } = await import("./SnippetHost.svelte");

const SETTINGS = { reviewsInOrder: false, inOrder: true, retention: 0.9, puzzleLadder: [14, 60, 180] };

const open = (settings, options = {}) => {
	const target = document.createElement("div");
	document.body.append(target);
	const props = $state({ settings: { ...SETTINGS, ...settings }, form: null, fsrsParameters: null, ...options });
	const app = mount(DeckSettings, { target, props });
	flushSync();
	const section = name => [...target.querySelectorAll("section")].find(s => s.querySelector("h3")?.textContent === name);
	return {
		props, section,
		headings: () => [...target.querySelectorAll("h3")].map(h => h.textContent),
		chosen: name => section(name).querySelector(".radio-choice:has(input:checked)").textContent.trim(),
		overwriteForm: () => target.querySelector(".overwrite-row"),
		buttons: () => [...target.querySelectorAll(".overwrite-row button")].map(b => [b.textContent.trim(), b.disabled]),
		close: () => { unmount(app); target.remove() }
	};
}

describe("the settings of a deck", () => {
	beforeEach(() => forms.submits.length = 0);

	it("are all there with their own values, on a deck without subdecks too, where Overwrite is disabled", () => {
		const view = open({});
		expect(view.headings()).toEqual(["Review order", "Subdeck progression", "Desired retention", "Puzzle card intervals", "Overwrite settings in subdecks"]);
		expect(view.chosen("Review order")).toBe("Random");
		expect(view.chosen("Subdeck progression")).toBe("Progression");
		expect(view.section("Desired retention").querySelector("input").value).toBe("90.0");
		expect(view.section("Puzzle card intervals").querySelector("input").value).toBe("14, 60, 180");
		expect(view.buttons()).toEqual([["Overwrite", true]]);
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

	it("close their explanation when the focus goes elsewhere, not into it", () => {
		const view = open({});
		const [first, second] = ["Review order", "Subdeck progression"].map(name => view.section(name));
		const title = section => section.querySelector("h3 button");
		const enter = section => { title(section).focus(); title(section).click(); flushSync(); };
		enter(first);
		expect(first.querySelector(".explanation")).not.toBe(null);
		enter(second);
		expect([first, second].map(section => !!section.querySelector(".explanation"))).toEqual([false, true]);
		view.close();
	});

	it("can overwrite the subdecks'", () => {
		const view = open({}, { subdecks: true });
		expect(view.buttons().map(([, disabled]) => disabled)).toEqual([false]);
		view.close();
	});

	it("in the user's Settings overwrite in all decks", () => {
		const view = open({}, { everywhere: true });
		expect(view.buttons()).toEqual([["Overwrite", false]]);
		expect(view.headings().at(-1)).toBe("Overwrite settings in all decks");
		view.close();
	});

	it("on a marketplace deck are all the studier's own to change", () => {
		const view = open({}, { taken: true, subdecks: true });
		view.section("Puzzle card intervals").querySelector("h3 button").click();
		flushSync();
		expect(view.section("Puzzle card intervals").textContent).toContain("it starts as the author's");
		expect(view.section("Puzzle card intervals").querySelector("input").value).toBe("14, 60, 180");
		expect(view.buttons()).toHaveLength(1);
		view.close();
	});

	it("Overwrite asks which, and sends only those ticked, once confirmed", async () => {
		const view = open({ reviewsInOrder: true }, { subdecks: true });
		const form = view.overwriteForm();
		const sent = [];
		form.requestSubmit = () => sent.push(new FormData(form).getAll("setting"));
		const settled = () => new Promise(resolve => setTimeout(resolve));
		// the popup's own part is drawn by ModalHost: here, in a stand-in
		const press = async (ticks, answer) => {
			modals.confirmModal.mockImplementationOnce(async options => {
				const host = document.createElement("div");
				document.body.append(host);
				const body = mount(ModalBody, { target: host, props: { body: options.body } });
				flushSync();
				expect(options.title).toBe("Overwrite settings in subdecks");
				expect([...host.querySelectorAll("label")].map(l => l.textContent)).toEqual([
					"Review order: in order", "Subdeck progression: progression", "Desired retention: 90.0%", "Puzzle card intervals: 14, 60, 180"]);
				expect([...host.querySelectorAll("input")].some(input => input.checked)).toBe(false);
				expect(options.disabled()).toBe(true);
				for (const i of ticks) host.querySelectorAll("input")[i].click();
				flushSync();
				expect(options.disabled()).toBe(ticks.length === 0);
				unmount(body);
				host.remove();
				return answer;
			});
			form.querySelector("button").click();
			await settled();
		};
		await press([0, 2], false);
		expect(sent).toEqual([]);
		await press([3], true);
		await press([0, 2], true);
		expect(sent).toEqual([["puzzleLadder"], ["reviewsInOrder", "retention"]]);
		view.close();
	});

	it("say so once overwritten, or what was refused, under that setting", () => {
		const view = open({}, { subdecks: true });
		view.props.form = { setting: "overwrite", overwritten: true };
		flushSync();
		expect(view.overwriteForm().textContent).toContain("Overwritten.");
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
		await submit({ formElement: field.form, formData: new FormData(field.form) })({ result: { type: "success" }, update: async () => {} });
		flushSync();
		expect(field.value).toBe("14, 60, 180");
		view.close();
	});

	it("keep the retention stepped to while an earlier step is being saved, and save the last", async () => {
		const view = open({});
		const input = view.section("Desired retention").querySelector("input"), form = input.form;
		const { submit } = forms.submits.find(entry => entry.form === form);
		const sent = [];
		form.requestSubmit = () => {
			const cancel = vi.fn(), formData = new FormData(form);
			const done = submit({ formElement: form, formData, cancel });
			if (!cancel.mock.calls.length) sent.push({ value: formData.get("retention"), done });
		};
		const step = value => { input.value = value; for (const type of ["input", "change"]) input.dispatchEvent(new Event(type, { bubbles: true })); flushSync(); };
		const answer = (i, during = () => {}) => sent[i].done({ result: { type: "success" }, update: async () => {
			during();
			view.props.settings = { ...view.props.settings, retention: Number(sent[i].value) / 100 };
			flushSync();
		} });
		step("89.9");
		step("89.8");
		step("89.7");
		expect(sent).toHaveLength(1);
		await answer(0);
		expect(input.value).toBe("89.7");
		expect(sent.map(({ value }) => Number(value))).toEqual([89.9, 89.7]);
		await answer(1, () => step("89.6"));
		flushSync();
		expect(input.value).toBe("89.6");
		await answer(2);
		flushSync();
		expect(input.value).toBe("89.6");
		view.props.settings = { ...view.props.settings, retention: 0.8 };
		flushSync();
		expect(input.value).toBe("80.0");
		view.close();
	});
});
