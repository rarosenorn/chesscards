import { describe, it, expect } from "vitest"
import { readdirSync, readFileSync } from "node:fs"
import { pageTitle } from "./page-title.js"
import { WIKI_SECTIONS } from "./wiki-sections.js"

const at = (route, data = {}, search = "") => pageTitle({ route, data, url: new URL(`http://localhost/x${search}`) });
const deck = { deck: { name: "Defending 101" } };
const tab = name => `/(standard-layout)/my-flashcards/[id=uuid]/${name}`;

describe("a page's title", () => {
	it("is the page first and the site last, the front page saying what the site is", () => {
		expect(at("/(standard-layout)")).toBe("Chesscards: chess flashcards with spaced repetition");
		expect(at("/(standard-layout)/marketplace", { pageTitle: "Marketplace" })).toBe("Marketplace - Chesscards");
		expect(at("/(standard-layout)/marketplace/[slug]", { pageTitle: "Defending 101" })).toBe("Defending 101 - Chesscards");
		expect(at("/login")).toBe("Log in - Chesscards");
		expect(at("/(standard-layout)/profile", { pageTitle: "Settings" })).toBe("Account settings - Chesscards");
		expect(at("/(standard-layout)/admin", { pageTitle: "Admin" })).toBe("Admin - Chesscards");
		expect(at("/(standard-layout)/admin/payouts", { pageTitle: "Payouts" })).toBe("Admin: Payouts - Chesscards");
		expect(at("/(standard-layout)/author/payouts", { pageTitle: "Author dashboard" })).toBe("Payouts - Chesscards");
		expect(at("/(standard-layout)/payouts/confirm", { pageTitle: "Payout email" })).toBe("Confirm payout email - Chesscards");
	})

	it("names the deck and the tab on a deck's pages", () => {
		expect(at(tab("study"), deck)).toBe("Defending 101: Study - Chesscards");
		expect(at(tab("add-cards"), deck)).toBe("Defending 101: Add cards - Chesscards");
		expect(at(tab("settings"), { ...deck, pageTitle: "Settings" })).toBe("Defending 101: Settings - Chesscards");
		expect(at(tab("request-changes"), { deck: { name: "As sold" }, deckName: "Mine", pageTitle: "x" })).toBe("Mine: Request changes - Chesscards");
	})

	it("is each wiki section's own", () => {
		expect(at("/(standard-layout)/wiki", {}, "?section=cram")).toBe("Cram - Chesscards wiki");
		expect(at("/(standard-layout)/wiki")).toBe("Editor - Chesscards wiki");
		expect(new Set(WIKI_SECTIONS.map(section => section.title)).size).toBe(WIKI_SECTIONS.length);
	})

	it("says when a page is not there", () => {
		expect(pageTitle({ route: null, error: { message: "Not Found" }, status: 404 })).toBe("Page not found - Chesscards");
		expect(pageTitle({ route: "/login", error: { message: "x" }, status: 500 })).toBe("Something went wrong - Chesscards");
	})

	it("is there for every page: none is left with the site's name alone", () => {
		const root = "src/routes";
		const files = readdirSync(root, { recursive: true });
		const pages = files.filter(file => /\+page(@.*)?\.svelte$/.test(file)).map(file => file.replace(/\/?\+page.*$/, ""));
		// whether a load of the page's own or of a layout above it names it
		const named = dir => {
			for (let at = dir; ; at = at.slice(0, Math.max(0, at.lastIndexOf("/")))) {
				const loads = files.filter(file => file.slice(0, Math.max(0, file.lastIndexOf("/"))) === at
					&& (at === dir ? /\+(page|layout)(\.server)?\.js$/ : /\+layout(\.server)?\.js$/).test(file));
				if (loads.some(file => readFileSync(`${root}/${file}`, "utf8").includes("pageTitle"))) return true;
				if (!at) return false;
			}
		}
		expect(pages.length).toBeGreaterThan(30);
		for (const page of pages) {
			const title = at(`/${page}`, { ...(named(page) && { pageTitle: "Named" }), ...(page.includes("[id=uuid]") && deck) });
			expect(title, page).toMatch(/^\S.* - Chesscards( wiki)?$|^Chesscards: /);
			if (page.includes("my-flashcards/[id=uuid]")) expect(title, page).toMatch(/^Defending 101: /);
		}
	})
})
