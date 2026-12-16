import { describe, it, expect, vi } from "vitest"
import { mount, unmount, tick } from "svelte"
import DateRangePicker from "./DateRangePicker.svelte"

const LAST_MONTH = { preset: "previous-month", fromDay: "2026-11-01", toDay: "2026-11-30", today: "2026-12-14" };

const open = async (range = LAST_MONTH, earliest = "2026-10-20") => {
	const target = document.createElement("div");
	const outside = document.createElement("p");
	document.body.append(target, outside);
	const onpick = vi.fn();
	const app = mount(DateRangePicker, { target, props: { range, earliest, onpick } });
	await tick();
	const q = selector => target.querySelector(selector);
	const all = selector => [...target.querySelectorAll(selector)];
	const day = n => all(".day").find(el => el.textContent.trim() === String(n));
	const view = {
		onpick,
		trigger: () => q(".trigger"),
		popover: () => q(".popover"),
		press: async el => { el.click(); await tick(); },
		toggle: async () => { q(".trigger").click(); await tick(); },
		presets: () => all(".presets button").map(el => `${el.textContent.trim()}${el.getAttribute("aria-current") ? " (current)" : ""}`),
		preset: name => all(".presets button").find(el => el.textContent.trim() === name),
		month: () => q(".month-name")?.textContent.trim(),
		steps: () => all(".step").map(el => el.classList.contains("hidden") ? "-" : el.getAttribute("aria-label")),
		day,
		shaded: () => all(".day.in").map(el => Number(el.textContent)),
		ends: () => all(".day.end").map(el => Number(el.textContent)),
		disabled: () => all(".day:disabled").map(el => Number(el.textContent)),
		blanks: () => all(".grid > *").slice(7).findIndex(el => el.classList.contains("day")),
		weekdays: () => all(".weekday").map(el => el.textContent),
		step: label => q(`[aria-label="${label}"]`),
		apply: () => q(".apply"),
		hover: async n => { day(n).dispatchEvent(new PointerEvent("pointerenter")); await tick(); },
		fields: () => all(".typed input"),
		type: async (field, text) => { field.value = text; field.dispatchEvent(new Event("input", { bubbles: true })); await tick(); },
		enter: async field => { field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); await tick(); },
		key: async key => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); await tick(); },
		pointer: async el => { el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); await tick(); },
		outside,
		close: () => { unmount(app); target.remove(); outside.remove(); }
	};
	return view;
};

describe("the Sales date range picker", () => {
	it("names the range; opens on its month with its days shaded, the presets beside, the days to come greyed", async () => {
		const view = await open({ ...LAST_MONTH, toDay: "2026-12-14", fromDay: "2026-12-01", preset: "month-to-date" });
		expect(view.trigger().querySelector(".label:not(.unseen)").textContent.replace(/\s+/g, " ").trim()).toBe("2026-12-01 - 2026-12-14");
		expect(view.popover()).toBe(null);
		expect([...view.trigger().querySelectorAll(".label.unseen")].map(el => el.textContent.replace(/\s+/g, " ").trim())).toEqual([
			"2026-12-01 - 2026-12-14", "2026-11-01 - 2026-11-30", "2026-01-01 - 2026-12-14", "2025-01-01 - 2025-12-31", "2026-10-20 - 2026-12-14"
		]);
		await view.toggle();
		expect(view.trigger().getAttribute("aria-expanded")).toBe("true");
		expect(view.presets()).toEqual(["Month to date (current)", "Previous month", "Year to date", "Previous year", "All time", "Custom"]);
		expect([view.month(), view.steps()]).toEqual(["December 2026", ["Previous month", "-"]]);
		expect(view.shaded()).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));
		expect(view.ends()).toEqual([1, 14]);
		expect(view.disabled()).toEqual(Array.from({ length: 17 }, (_, i) => i + 15));
		expect(view.fields().map(field => field.value)).toEqual(["2026-12-01", "2026-12-14"]);
		await view.toggle();
		expect(view.popover()).toBe(null);
		view.close();
	});

	it("weeks start on Monday: November 2026 opens on a Sunday, six blanks in; December on a Tuesday, one", async () => {
		const view = await open();
		await view.toggle();
		expect([view.weekdays(), view.blanks()]).toEqual([["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"], 6]);
		await view.press(view.step("Next month"));
		expect(view.blanks()).toBe(1);
		view.close();
	});

	it("a preset picks at once and closes", async () => {
		const view = await open();
		await view.toggle();
		await view.press(view.preset("Previous year"));
		expect(view.onpick).toHaveBeenLastCalledWith("range=previous-year");
		expect(view.popover()).toBe(null);
		view.close();
	});

	it("two days clicked pick the days between, either way round, across months; the first shades to the pointer", async () => {
		const view = await open();
		await view.toggle();
		expect(view.month()).toBe("November 2026");
		expect(view.presets()[1]).toBe("Previous month (current)");
		await view.press(view.day(20));
		expect(view.fields().map(field => field.value)).toEqual(["2026-11-20", ""]);
		expect([view.presets()[1], view.presets().at(-1)]).toEqual(["Previous month", "Custom (current)"]);
		expect(view.onpick).not.toHaveBeenCalled();
		await view.hover(17);
		expect(view.shaded()).toEqual([17, 18, 19, 20]);
		await view.press(view.day(17));
		expect(view.onpick).toHaveBeenLastCalledWith("from=2026-11-17&to=2026-11-20");
		expect(view.popover()).toBe(null);

		await view.toggle();
		await view.press(view.day(25));
		await view.press(view.step("Next month"));
		expect(view.month()).toBe("December 2026");
		await view.press(view.day(3));
		expect(view.onpick).toHaveBeenLastCalledWith("from=2026-11-25&to=2026-12-03");

		await view.toggle();
		await view.press(view.day(9));
		await view.press(view.day(9));
		expect(view.onpick).toHaveBeenLastCalledWith("from=2026-11-09&to=2026-11-09");
		view.close();
	});

	it("goes back no further than the month of the first sale, forward no further than this month", async () => {
		const view = await open();
		await view.toggle();
		expect(view.steps()).toEqual(["Previous month", "Next month"]);
		await view.press(view.step("Previous month"));
		expect([view.month(), view.steps()]).toEqual(["October 2026", ["-", "Next month"]]);
		view.close();
		const none = await open(LAST_MONTH, null);
		await none.toggle();
		expect(none.steps()).toEqual(["-", "Next month"]);
		none.close();
	});

	it("days typed: the calendar goes to them; Enter or Apply picks them, a day to come stopping at today; a wrong one is marked and nothing picked", async () => {
		const view = await open();
		await view.toggle();
		const [from, to] = view.fields();
		await view.type(from, "2026-10-28");
		expect(view.month()).toBe("October 2026");
		await view.type(to, "2027-01-03");
		expect([view.month(), document.querySelector(".grid").getAttribute("role")]).toEqual(["December 2026", "group"]);
		await view.enter(to);
		expect(view.onpick).toHaveBeenLastCalledWith("from=2026-10-28&to=2026-12-14");

		await view.toggle();
		const [from2, to2] = view.fields();
		await view.type(from2, "2026-02-30");
		await view.type(to2, "soon");
		await view.press(view.apply());
		expect([from2.getAttribute("aria-invalid"), to2.getAttribute("aria-invalid")]).toEqual(["true", "true"]);
		expect(view.onpick).toHaveBeenCalledTimes(1);
		await view.type(from2, "2026-12-20");
		await view.type(to2, "2026-12-01");
		await view.enter(from2);
		expect([from2.getAttribute("aria-invalid"), to2.getAttribute("aria-invalid")]).toEqual(["true", null]);
		await view.type(from2, " 2026-11-30 ");
		await view.enter(from2);
		expect(view.onpick).toHaveBeenLastCalledWith("from=2026-11-30&to=2026-12-01");
		view.close();
	});

	it("Custom: marked for days of one's own; pressed, it clears the days and puts the cursor in From", async () => {
		const view = await open({ preset: null, fromDay: "2026-11-03", toDay: "2026-11-17", today: "2026-12-14" });
		expect(view.trigger().querySelector(".label:not(.unseen)").textContent.replace(/\s+/g, " ").trim()).toBe("2026-11-03 - 2026-11-17");
		expect(view.trigger().querySelectorAll(".label.unseen")).toHaveLength(6);
		await view.toggle();
		expect(view.presets().at(-1)).toBe("Custom (current)");
		expect(view.shaded()).toHaveLength(15);
		await view.press(view.preset("Custom"));
		expect(document.activeElement).toBe(view.fields()[0]);
		expect([view.shaded(), view.fields().map(field => field.value), view.popover() != null]).toEqual([[], ["", ""], true]);
		view.close();

		const preset = await open();
		await preset.toggle();
		await preset.press(preset.preset("Custom"));
		expect(preset.presets()).toEqual(["Month to date", "Previous month", "Year to date", "Previous year", "All time", "Custom (current)"]);
		expect([preset.shaded(), preset.fields().map(field => field.value)]).toEqual([[], ["", ""]]);
		await preset.press(preset.day(4));
		await preset.press(preset.day(6));
		expect(preset.onpick).toHaveBeenLastCalledWith("from=2026-11-04&to=2026-11-06");
		await preset.toggle();
		expect([preset.presets()[1], preset.shaded()]).toEqual(["Previous month (current)", Array.from({ length: 30 }, (_, i) => i + 1)]);
		preset.close();
	});

	it("Escape closes, back on the button; a press outside closes, one inside does not", async () => {
		const view = await open();
		await view.toggle();
		await view.key("Escape");
		expect(view.popover()).toBe(null);
		expect(document.activeElement).toBe(view.trigger());
		await view.toggle();
		await view.pointer(view.day(5));
		expect(view.popover()).not.toBe(null);
		await view.pointer(view.outside);
		expect(view.popover()).toBe(null);
		expect(view.onpick).not.toHaveBeenCalled();
		view.close();
	});
});
