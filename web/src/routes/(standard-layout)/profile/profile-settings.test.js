import { describe, it, expect, vi } from "vitest"
import { mount, unmount, tick } from "svelte"
import { DEFAULT_BOARD_PREFS } from "$lib/board-prefs.js"
import { settleModal } from "$lib/modals.svelte.js"

vi.mock("$app/forms", () => ({ enhance: () => ({ destroy() {} }) }));
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
const deleteUser = vi.fn();
vi.mock("$lib/auth-client.js", () => ({ authClient: { deleteUser: (...args) => deleteUser(...args) } }));
const moved = [];
vi.mock("cm-chessboard/src/Chessboard.js", () => ({ Chessboard: class { destroy() {} addMarker() {} removeMarkers() {} async movePiece(from, to) { moved.push(`${from}${to}`) } } }));
const { default: Page } = await import("./+page.svelte");

// a group of board options by its name: its legend, or the tab that shows it
const group = (target, name) => [...target.querySelectorAll("fieldset")].find(f =>
	(f.querySelector("legend")?.textContent ?? document.getElementById(f.getAttribute("aria-labelledby"))?.textContent.trim()) === name);

const open = ({ form = null } = {}) => {
	const target = document.createElement("div");
	document.body.append(target);
	const app = mount(Page, { target, props: { form, data: {
		user: { displayName: "Me", email: "me@example.com" }, boardPrefs: DEFAULT_BOARD_PREFS, rolloverHour: 4,
		deckSettings: { reviewsInOrder: false, inOrder: true, retention: 0.9, puzzleLadder: [14, 60, 180] },
		hasPublished: false, payouts: null, twoFactor: { required: false }
	} } });
	return { target, close: () => { unmount(app); target.remove(); } };
}

describe("Settings' sections", () => {
	it("are headed as the deck's are, from the name down to the danger zone", async () => {
		const view = open();
		expect([...view.target.querySelectorAll(".container > section > h3")].map(h => h.textContent.trim()))
			.toEqual(["Display name", "Board", "Next day starts at", "Review order", "Subdeck progression", "Desired retention", "Puzzle card intervals", "Overwrite settings in all decks", "Danger zone"]);
		expect(view.target.querySelector("#display-name").labels[0].textContent).toBe("Display name");
		view.close();
	})
})

describe("Settings' board", () => {
	it("names every piece set and board color on hover, and offers no Default contrast", async () => {
		const view = open();
		await tick();
		expect([...view.target.querySelectorAll(".piece-set")].map(l => l.dataset.tip)).toEqual(["Merida alt", "Merida", "Cburnett", "mpchess", "Fantasy"]);
		const themes = [...view.target.querySelectorAll(".board-swatch")].map(l => l.dataset.tip);
		expect(themes).toEqual(["Brown1", "Brown2", "Brown3", "Wood", "Green1", "Green2", "Blue1", "Blue2", "Blue3", "Purple", "Grey and white", "Olive"]);
		expect(themes).not.toContain("Default contrast");
		view.close();
	})

	it("shows a board corner for each border and coordinates choice, None included", async () => {
		const view = open();
		await tick();
		const fieldset = name => group(view.target, name);
		for (const [legend, names] of [["Border", ["Black", "Frame"]], ["Coordinates", ["Show", "High contrast"]]]) {
			const tiles = [...fieldset(legend).querySelectorAll(".tile")];
			expect(tiles.map(t => t.dataset.tip)).toEqual([...names, "None"]);
			expect(tiles.map(t => !!t.querySelector("svg.cm-chessboard"))).toEqual([true, true, true]);
		}
		const corner = fieldset("Coordinates").querySelectorAll(".tile svg");
		expect([...corner].map(svg => [...svg.querySelectorAll(".coordinate")].map(t => t.textContent))).toEqual([["8", "7"], ["8", "7"], []]);
		expect(corner[1].classList.contains("contrast-coordinates")).toBe(true);
		expect(fieldset("Border").querySelector(".tile svg path")).not.toBe(null);
		view.close();
	})

	it("demos a piece animation pill by moving the knight, and a highlight pill only by its tint", async () => {
		const view = open();
		await tick();
		const pills = name => [...group(view.target, name).querySelectorAll(".radio-choice")];
		pills("Highlight last move")[1].click();
		await new Promise(resolve => setTimeout(resolve, 600));
		expect(moved).toEqual([]);
		pills("Piece animation")[0].click();
		await new Promise(resolve => setTimeout(resolve, 600));
		expect(moved).toEqual(["c3d5", "d5c3"]);
		moved.length = 0;
		view.close();
	})

	it("highlights the last move never, where the board opens or on every move, and saves the choice at once", async () => {
		const view = open();
		await tick();
		const fieldset = group(view.target, "Highlight last move");
		const pills = () => [...fieldset.querySelectorAll(".radio-choice")].map(pill => pill.textContent.trim());
		expect(pills()).toEqual(["Where the board opens", "On every move", "Never"]);
		expect(fieldset.querySelector(".radio-choice:has(input:checked)").textContent.trim()).toBe("Where the board opens");
		const form = fieldset.closest("form");
		form.requestSubmit = vi.fn();
		fieldset.querySelectorAll("input")[2].click();
		await tick();
		expect(form.requestSubmit).toHaveBeenCalled();
		expect(new FormData(form).get("highlight")).toBe("never");
		expect(fieldset.querySelector(".radio-choice:has(input:checked)").textContent.trim()).toBe("Never");
		fieldset.querySelectorAll("input")[1].click();
		await tick();
		expect(new FormData(form).get("highlight")).toBe("every");
		view.close();
	})

	it("shows coordinates, in high contrast or not at all, and saves the choice at once", async () => {
		const view = open();
		await tick();
		const fieldset = group(view.target, "Coordinates");
		const tip = tile => tile.dataset.tip;
		expect(tip(fieldset.querySelector(".tile.selected"))).toBe("Show");
		const form = fieldset.closest("form");
		form.requestSubmit = vi.fn();
		fieldset.querySelectorAll("input")[1].click();
		await tick();
		expect(form.requestSubmit).toHaveBeenCalled();
		expect(new FormData(form).get("coordinates")).toBe("contrast");
		expect(tip(fieldset.querySelector(".tile.selected"))).toBe("High contrast");
		fieldset.querySelectorAll("input")[2].click();
		await tick();
		expect(new FormData(form).get("coordinates")).toBe("hide");
		expect(tip(fieldset.querySelector(".tile.selected"))).toBe("None");
		view.close();
	})
})

describe("Delete account", () => {
	const remove = async view => {
		[...view.target.querySelectorAll("button")].find(b => b.textContent.trim() === "Delete account").click();
		settleModal(true);
		await new Promise(resolve => setTimeout(resolve));
		return view.target.querySelector(".danger-zone").textContent;
	};

	it("says why when the email could not be asked for, and can be tried again", async () => {
		const view = open();
		deleteUser.mockResolvedValue({ error: { code: "UNREACHABLE", message: "Could not reach the server." } });
		const failed = await remove(view);
		expect(failed).toContain("Could not reach the server.");
		expect(failed).not.toContain("Check your email");
		deleteUser.mockResolvedValue({ error: null });
		const sent = await remove(view);
		expect(sent).toContain("Check your email");
		expect(sent).not.toContain("Could not reach the server.");
		view.close();
	})
})
