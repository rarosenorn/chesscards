import { describe, it, expect, vi } from "vitest"
import { mount, unmount, tick } from "svelte"
import { DEFAULT_BOARD_PREFS } from "$lib/board-prefs.js"

vi.mock("$app/forms", () => ({ enhance: () => ({ destroy() {} }) }));
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("$lib/auth-client.js", () => ({ authClient: {} }));
vi.mock("cm-chessboard/src/Chessboard.js", () => ({ Chessboard: class { destroy() {} } }));
const { default: Page } = await import("./+page.svelte");

const open = ({ form = null } = {}) => {
	const target = document.createElement("div");
	document.body.append(target);
	const app = mount(Page, { target, props: { form, data: {
		user: { displayName: "Me", email: "me@example.com" }, boardPrefs: DEFAULT_BOARD_PREFS, rolloverHour: 4, desiredRetention: 0.9,
		hasPublished: false, payouts: null, twoFactor: { required: false }
	} } });
	return { target, close: () => { unmount(app); target.remove(); } };
}

describe("Settings' sections", () => {
	it("are headed as the deck's are, from the name down to the danger zone", async () => {
		const view = open();
		expect([...view.target.querySelectorAll(".container > section > h3")].map(h => h.textContent.trim()))
			.toEqual(["Display name", "Board", "A new day starts at", "Desired retention", "Account", "Danger zone"]);
		expect(view.target.querySelector("#display-name").labels[0].textContent).toBe("Display name");
		view.close();
	})
})

describe("Settings' desired retention", () => {
	it("offers 80% to 97%, the user's own choice marked, and saves a new one at once", async () => {
		const view = open();
		await tick();
		const section = [...view.target.querySelectorAll("section")].find(f => f.querySelector("h3")?.textContent === "Desired retention");
		expect([...section.querySelectorAll(".pill")].map(p => p.textContent.trim())).toEqual(["80%", "85%", "90%", "95%", "97%"]);
		expect(section.querySelector(".pill.selected").textContent.trim()).toBe("90%");
		const form = section.querySelector("form");
		form.requestSubmit = vi.fn();
		section.querySelectorAll("input")[3].click();
		await tick();
		expect(form.requestSubmit).toHaveBeenCalled();
		expect(section.querySelector(".pill.selected").textContent.trim()).toBe("95%");
		expect([...section.querySelectorAll("form")].find(f => f.getAttribute("action") === "?/retentionEverywhere").textContent.trim()).toBe("Use for all decks");
		view.close();
	})
})

describe("Settings' board", () => {
	it("names every piece set and board color on hover, and offers no Default contrast", async () => {
		const view = open();
		await tick();
		expect([...view.target.querySelectorAll(".piece-set")].map(l => l.dataset.tip)).toEqual(["Merida alt", "Merida", "Cburnett", "mpchess", "Fantasy"]);
		const themes = [...view.target.querySelectorAll(".board-swatch")].map(l => l.dataset.tip);
		expect(themes.slice(0, 3)).toEqual(["Brown", "Browner", "Brownest"]);
		expect(themes.slice(6, 9)).toEqual(["Blue", "Bluer", "Bluest"]);
		expect(themes).not.toContain("Default contrast");
		view.close();
	})

	it("shows coordinates, in high contrast or hidden, and saves the choice at once", async () => {
		const view = open();
		await tick();
		const fieldset = [...view.target.querySelectorAll("fieldset")].find(f => f.querySelector("legend").textContent === "Coordinates");
		expect([...fieldset.querySelectorAll(".pill")].map(p => p.textContent.trim())).toEqual(["Show", "High contrast", "Hide"]);
		expect(fieldset.querySelector(".pill.selected").textContent.trim()).toBe("Show");
		const form = fieldset.closest("form");
		form.requestSubmit = vi.fn();
		fieldset.querySelectorAll("input")[1].click();
		await tick();
		expect(form.requestSubmit).toHaveBeenCalled();
		expect(new FormData(form).get("coordinates")).toBe("contrast");
		expect(fieldset.querySelector(".pill.selected").textContent.trim()).toBe("High contrast");
		fieldset.querySelectorAll("input")[2].click();
		await tick();
		expect(new FormData(form).get("coordinates")).toBe("hide");
		expect(fieldset.querySelector(".pill.selected").textContent.trim()).toBe("Hide");
		view.close();
	})
})
