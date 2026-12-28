import { describe, it, expect } from "vitest"
import { unlockedDeckIds, firstLockedDeck, newCardRanks, reviewRanks, deckListing, deckOutline, readingOrder, byReadingOrder, deckTrail, deckPath, deckSubtree, cardsUnder, deckChoices } from "./deck-tree.js"

const deck = (id, position, parent_id = null, in_order = true) => ({ id, name: id, position, parent_id, in_order });
const mixed = (id, position, parent_id = null) => deck(id, position, parent_id, false);
let nextId = 0;
const card = (deck_id, state, position = ++nextId) => ({ id: `card${++nextId}`, deck_id, card_type: "basic", state, position });
const fresh = (deck_id, position) => card(deck_id, 0, position);
const learning = deck_id => card(deck_id, 1);
const learned = deck_id => card(deck_id, 2);
const many = (count, make, deck_id) => Array.from({ length: count }, () => make(deck_id));

const open = (decks, cards, rootId) => [...unlockedDeckIds(decks, cards, rootId)].sort();

describe("decks in order", () => {
	const decks = [deck("top", 1), deck("a", 1, "top"), deck("b", 2, "top"), deck("c", 3, "top")];

	it("opens only the first deck inside while its cards are new", () => {
		expect(open(decks, [fresh("a"), fresh("b"), fresh("c")])).toEqual(["a", "top"]);
	})

	it("opens each next deck once all before it are learned", () => {
		expect(open(decks, [learned("a"), fresh("b"), fresh("c")])).toEqual(["a", "b", "top"]);
		expect(open(decks, [learned("a"), learned("b"), fresh("c")])).toEqual(["a", "b", "c", "top"]);
	})

	it("keeps a later deck shut behind an unlearned one, whatever its own cards", () => {
		expect(open(decks, [fresh("a"), learned("b"), fresh("c")])).toEqual(["a", "top"]);
	})

	it("passes a deck when every card is seen and four in five have graduated", () => {
		expect(open(decks, [...many(4, learned, "a"), learning("a"), fresh("b")])).toEqual(["a", "b", "top"]);
		expect(open(decks, [...many(3, learned, "a"), ...many(2, learning, "a"), fresh("b")])).toEqual(["a", "top"]);
		expect(open(decks, [...many(9, learned, "a"), fresh("a"), fresh("b")])).toEqual(["a", "top"]);
	})

	it("counts a puzzle card solved once for good, missed later or not", () => {
		const puzzle = fields => ({ ...card("a", null), card_type: "puzzle", last_review: "2026-12-01", reps: 0, ...fields });
		expect(open(decks, [puzzle({}), fresh("b")])).toEqual(["a", "top"]);
		expect(open(decks, [puzzle({ reps: 1 }), fresh("b")])).toEqual(["a", "b", "top"]);
		expect(open(decks, [puzzle({ solved: true }), fresh("b")])).toEqual(["a", "b", "top"]);
	})

	it("lets an empty deck pass without holding the next one shut", () => {
		expect(open(decks, [fresh("b"), fresh("c")])).toEqual(["a", "b", "top"]);
	})

	it("counts the deck's own cards as the first, ahead of the decks inside it", () => {
		expect(open(decks, [fresh("top"), fresh("a")])).toEqual(["top"]);
		expect(open(decks, [learned("top"), fresh("a"), fresh("b")])).toEqual(["a", "top"]);
	})

	it("asks four in five of each deck inside one in order, but only overall of one whose decks are all open", () => {
		// 8 of 10 under a have graduated, though only 3 of 5 inside a2 have
		const cards = [...many(5, learned, "a1"), ...many(3, learned, "a2"), ...many(2, learning, "a2"), fresh("b")];
		const inside = [deck("a1", 1, "a"), deck("a2", 2, "a")];
		expect(open([...decks, ...inside], cards)).toEqual(["a", "a1", "a2", "top"]);
		expect(open([deck("top", 1), mixed("a", 1, "top"), deck("b", 2, "top"), ...inside], cards)).toEqual(["a", "a1", "a2", "b", "top"]);
	})

	it("asks it at every level down, and of the cards sitting beside decks", () => {
		const nested = [...decks, deck("a1", 1, "a"), deck("x", 1, "a1"), deck("y", 2, "a1")];
		const rest = [...many(20, learned, "x"), fresh("b")];
		expect(open(nested, [...rest, learning("y")])).not.toContain("b");
		expect(open(nested, [...rest, learned("y"), learning("a")])).not.toContain("a1");
		expect(open(nested, [...rest, learned("y"), learned("a")])).toContain("b");
	})
})

describe("any nesting of decks in order and open", () => {
	// the same random trees each run
	let seed = 7;
	const random = n => (seed = seed * 48271 % 2147483647) % n;
	const tree = () => {
		const decks = [deck("d0", 1, null, random(2) === 0)];
		for (let i = 1; i < 9; i++) decks.push(deck(`d${i}`, i, `d${random(i)}`, random(2) === 0));
		return { decks, cards: decks.flatMap(entry => many(random(4), fresh, entry.id)) };
	}

	it("opens all in the end by learning what is open, naming on the way an open deck still short of the bar", () => {
		for (let round = 0; round < 200; round++) {
			const { decks, cards } = tree();
			for (let found; (found = firstLockedDeck(decks, cards)); ) {
				const unlocked = unlockedDeckIds(decks, cards);
				expect(unlocked.has(found.before.id)).toBe(true);
				const short = (found.own ? cards.filter(entry => entry.deck_id === found.before.id) : cardsUnder(decks, cards, found.before.id))
					.filter(entry => entry.state !== 2 && unlocked.has(entry.deck_id));
				expect(short.length).toBeGreaterThan(0);
				short[0].state = 2;
			}
			expect(unlockedDeckIds(decks, cards).size).toBe(decks.length);
		}
	})
})

describe("a deck unlocked ahead of its turn", () => {
	const decks = [deck("top", 1), deck("a", 1, "top"), { ...deck("b", 2, "top"), unlocked: true }, deck("c", 3, "top")];

	it("is open whatever stands before it, and only it", () => {
		expect(open(decks, [learning("a"), fresh("b"), fresh("c")])).toEqual(["a", "b", "top"]);
		expect(open(decks, [fresh("top"), fresh("a"), fresh("b"), fresh("c")])).toEqual(["b", "top"]);
	})

	it("leaves the deck after it waiting for every deck before", () => {
		const cards = [learning("a"), learned("b"), fresh("c")];
		expect(open(decks, cards)).toEqual(["a", "b", "top"]);
		const { locked, before } = firstLockedDeck(decks, cards);
		expect([locked.id, before.id]).toEqual(["c", "a"]);
		expect(open(decks, [learned("a"), learned("b"), fresh("c")])).toEqual(["a", "b", "c", "top"]);
	})
})

describe("mixed decks", () => {
	it("open every deck inside at once", () => {
		const decks = [mixed("top", 1), deck("a", 1, "top"), deck("b", 2, "top")];
		expect(open(decks, [fresh("a"), fresh("b")])).toEqual(["a", "b", "top"]);
	})

	it("leave each deck inside its own order", () => {
		// a course in order inside a mixed grouping keeps its order
		const decks = [mixed("top", 1), deck("course", 1, "top"), deck("c1", 1, "course"), deck("c2", 2, "course"), deck("other", 2, "top")];
		expect(open(decks, [fresh("c1"), fresh("c2"), fresh("other")])).toEqual(["c1", "course", "other", "top"]);
	})

	it("inside a deck in order open together once their turn comes", () => {
		const decks = [deck("top", 1), mixed("a", 1, "top"), deck("a1", 1, "a"), deck("a2", 2, "a"), deck("b", 2, "top")];
		expect(open(decks, [fresh("a1"), fresh("a2"), fresh("b")])).toEqual(["a", "a1", "a2", "top"]);
	})
})

describe("the first locked deck", () => {
	const decks = [deck("top", 1), deck("a", 1, "top"), deck("a1", 1, "a"), deck("a2", 2, "a"), deck("b", 2, "top"), deck("b1", 1, "b")];
	const names = found => found && { locked: found.locked.id, before: found.before.id, own: found.own };

	it("is the first shut one in reading order, with the deck holding it shut", () => {
		expect(names(firstLockedDeck(decks, [fresh("a1"), fresh("a2"), fresh("b1")]))).toEqual({ locked: "a2", before: "a1", own: false });
	})

	it("moves on as decks are learned", () => {
		expect(names(firstLockedDeck(decks, [learned("a1"), fresh("a2"), fresh("b1")]))).toEqual({ locked: "b", before: "a2", own: false });
	})

	it("is held shut by the cards of the deck it sits in, while those are not learned", () => {
		expect(names(firstLockedDeck(decks, [fresh("top"), fresh("a1")]))).toEqual({ locked: "a", before: "top", own: true });
	})

	it("is nothing when nothing is shut", () => {
		expect(firstLockedDeck(decks, [learned("a1"), learned("a2"), fresh("b1")])).toBe(null);
		expect(firstLockedDeck(decks.map(entry => ({ ...entry, in_order: false })), [fresh("a1"), fresh("b1")])).toBe(null);
	})
})

describe("a deck studied on its own", () => {
	// top: a (a1: a1x, a1y; a2), b (b1)
	const decks = [
		deck("top", 1), deck("a", 1, "top"), deck("a1", 1, "a"), deck("a1x", 1, "a1"), deck("a1y", 2, "a1"), deck("a2", 2, "a"),
		deck("b", 2, "top"), deck("b1", 1, "b")
	];
	const allNew = [fresh("a1x"), fresh("a1y"), fresh("a2"), fresh("b1")];

	it("is open though the deck it sits in would hold it shut", () => {
		expect(open(decks, allNew)).toEqual(["a", "a1", "a1x", "top"]);
		expect(open(decks, allNew, "b")).toEqual(["b", "b1"]);
		expect(open(decks, allNew, "a2")).toEqual(["a2"]);
	})

	it("keeps progression among the decks inside it", () => {
		expect(open(decks, allNew, "a1")).toEqual(["a1", "a1x"]);
		const found = firstLockedDeck(decks, allNew, "a1");
		expect([found.locked.id, found.before.id]).toEqual(["a1y", "a1x"]);
		expect(firstLockedDeck(decks, allNew, "b")).toBe(null);
	})

	it("reads as the top when loaded without the decks around it", () => {
		const alone = decks.filter(entry => ["a", "a1", "a1x", "a1y", "a2"].includes(entry.id));
		expect(open(alone, allNew)).toEqual(["a", "a1", "a1x"]);
	})
})

describe("the order new cards come in", () => {
	const ranked = (decks, cards) => {
		const ranks = newCardRanks(decks, cards);
		return [...cards].sort((x, y) => ranks.get(x.id) - ranks.get(y.id)).map(entry => `${entry.deck_id}${entry.position}`);
	}

	it("in order: the deck's own cards, then each deck inside in turn", () => {
		const decks = [deck("t", 1), deck("b", 2, "t"), deck("a", 1, "t")];
		const cards = [fresh("b", 1), fresh("a", 2), fresh("t", 1), fresh("a", 1), fresh("b", 2)];
		expect(ranked(decks, cards)).toEqual(["t1", "a1", "a2", "b1", "b2"]);
	})

	it("mixed: one from each in turn, each in its own order, its own cards taking a turn as well", () => {
		const decks = [mixed("t", 1), deck("a", 1, "t"), deck("b", 2, "t")];
		const cards = [fresh("a", 1), fresh("a", 2), fresh("a", 3), fresh("b", 1), fresh("b", 2), fresh("t", 1)];
		expect(ranked(decks, cards)).toEqual(["t1", "a1", "b1", "a2", "b2", "a3"]);
	})

	it("mixed around decks in order: each deck inside gives its cards in its own order", () => {
		const decks = [mixed("t", 1), deck("a", 1, "t"), deck("a1", 1, "a"), deck("a2", 2, "a"), deck("b", 2, "t")];
		const cards = [fresh("a2", 1), fresh("a1", 1), fresh("b", 1), fresh("b", 2), fresh("b", 3)];
		expect(ranked(decks, cards)).toEqual(["a11", "b1", "a21", "b2", "b3"]);
	})

	it("ranks a deck's cards alike whether it is studied alone or with the decks around it", () => {
		const decks = [mixed("t", 1), deck("a", 1, "t"), mixed("b", 2, "t"), deck("b1", 1, "b"), deck("b2", 2, "b")];
		const cards = [fresh("a", 1), fresh("b1", 1), fresh("b1", 2), fresh("b2", 1)];
		const inB = ranked(decks, cards).filter(name => name.startsWith("b"));
		expect(ranked(decks.filter(entry => entry.id.startsWith("b")), cards.filter(entry => entry.deck_id.startsWith("b")))).toEqual(inB);
	})
})

describe("the My flashcards list's rows", () => {
	// top: a (a1, a2), b · lone
	const decks = [deck("top", 1), deck("a", 1, "top"), deck("a1", 1, "a"), deck("a2", 2, "a"), deck("b", 2, "top"), deck("lone", 2)];
	const stats = new Map([
		["a1", { total: 4, seen: 4, graduated: 4, new: 0, learn: 0, review: 1 }],
		["a2", { total: 3, seen: 0, graduated: 0, new: 3, learn: 0, review: 0 }],
		["b", { total: 5, seen: 0, graduated: 0, new: 5, learn: 0, review: 0 }],
		["lone", { total: 2, seen: 0, graduated: 0, new: 2, learn: 0, review: 0 }]
	]);
	const rows = deckListing(decks, stats);
	const row = id => rows.find(entry => entry.deck.id === id);

	it("are every deck in reading order with its depth", () => {
		expect(rows.map(entry => [entry.deck.id, entry.level, entry.holdsDecks])).toEqual([
			["top", 0, true], ["a", 1, true], ["a1", 2, false], ["a2", 2, false], ["b", 1, false], ["lone", 0, false]
		]);
	})

	it("count everything under a deck, in a locked deck as in an open one", () => {
		expect(row("top")).toMatchObject({ new: 8, learn: 0, review: 1, total: 12, locked: false });
		expect(row("a")).toMatchObject({ new: 3, review: 1, locked: false });
		expect(row("b")).toMatchObject({ new: 5, locked: true });
		expect(row("lone")).toMatchObject({ new: 2, locked: false });
	})

	it("count a deck with no cards as nothing", () => {
		expect(deckListing([deck("empty", 1)], new Map())[0]).toMatchObject({ new: 0, learn: 0, review: 0, total: 0, locked: false });
	})
})

describe("the outline", () => {
	const decks = [deck("t", 1), deck("b", 2, "t"), deck("a2", 2, "a"), deck("a", 1, "t"), deck("a1", 1, "a"), deck("b1", 1, "b")];

	it("follows each deck with everything inside it, numbered under the top deck", () => {
		expect(deckOutline(decks).map(({ deck: entry, level, number }) => [entry.id, level, number])).toEqual([
			["t", 0, ""], ["a", 1, "1"], ["a1", 2, "1.1"], ["a2", 2, "1.2"], ["b", 1, "2"], ["b1", 2, "2.1"]
		]);
	})

	it("runs every level backwards when descending, each deck still ahead of its own", () => {
		expect(deckOutline(decks, true).map(({ deck: entry, number }) => [entry.id, number])).toEqual([
			["t", ""], ["b", "2"], ["b1", "2.1"], ["a", "1"], ["a2", "1.2"], ["a1", "1.1"]
		]);
	})

	it("numbers by place among siblings, not by the stored position", () => {
		const gapped = [deck("t", 1), deck("x", 3, "t"), deck("y", 7, "t"), deck("y1", 4, "y")];
		expect(deckOutline(gapped).map(entry => entry.number)).toEqual(["", "1", "2", "2.1"]);
	})

	it("puts cards in reading order, a deck's own before those of the decks inside it", () => {
		const cards = [fresh("b1", 1), fresh("t", 2), fresh("a", 1), fresh("t", 1), fresh("a1", 1)];
		const sorted = [...cards].sort(byReadingOrder(readingOrder(decks)));
		expect(sorted.map(entry => `${entry.deck_id}${entry.position}`)).toEqual(["t1", "t2", "a1", "a11", "b11"]);
	})

	it("gathers a deck with everything inside it, and its cards", () => {
		expect([...deckSubtree(decks, "a")].sort()).toEqual(["a", "a1", "a2"]);
		expect([...deckSubtree(decks, "b1")]).toEqual(["b1"]);
		const cards = [fresh("a"), fresh("a1"), fresh("a2"), fresh("b1")];
		expect(cardsUnder(decks, cards, "a")).toHaveLength(3);
		expect(cardsUnder(decks, cards, "t")).toHaveLength(4);
	})

	it("says a deck's place as the names down to it", () => {
		expect(deckPath(decks, "a1")).toBe("t › a › a1");
		expect(deckTrail(decks, "b")).toEqual(["t", "b"]);
	})

	it("offers every deck to put cards in, but none of a bought deck's", () => {
		const withBought = [deck("t", 1), { ...deck("bought", 1, "t"), bought: true }, { ...deck("inside", 1, "bought"), bought: true }];
		expect(deckChoices(withBought).map(choice => [choice.label.trim(), choice.disabled])).toEqual([
			["t", false], ["bought", true], ["inside", true]
		]);
	})
})

describe("the order reviews come in", () => {
	const deckOf = (id, position, parent_id, reviews_in_order) => ({ id, name: id, position, parent_id, in_order: false, reviews_in_order });
	const cardsOf = (...ids) => ids.map(id => ({ id, deck_id: id.slice(0, -1), position: +id.at(-1) }));
	// every card's random number, as given; 0 otherwise
	const order = (decks, cards, keys = {}) => {
		const ranks = reviewRanks(decks, cards, id => keys[id] ?? 0);
		return cards.map(card => card.id).sort((a, b) => ranks.get(a) - ranks.get(b));
	};

	it("in order: its own cards, then each deck inside, one finished before the next even when all are open", () => {
		const decks = [deckOf("top", 1, null, true), deckOf("a", 1, "top", true), deckOf("b", 2, "top", true)];
		expect(order(decks, cardsOf("b1", "a2", "a1", "b2", "top1"))).toEqual(["top1", "a1", "a2", "b1", "b2"]);
	});

	it("a random deck inside one in order waits its turn, shuffled within itself", () => {
		const decks = [deckOf("top", 1, null, true), deckOf("a", 1, "top", true), deckOf("b", 2, "top", false), deckOf("c", 3, "top", true)];
		expect(order(decks, cardsOf("a1", "b1", "b2", "b3", "c1"), { b1: 0.5, b2: 0.9, b3: 0.1 })).toEqual(["a1", "b3", "b1", "b2", "c1"]);
	});

	it("random: drawn from its own cards and the decks inside, one in order giving its next each time", () => {
		const decks = [deckOf("top", 1, null, false), deckOf("a", 1, "top", false), deckOf("b", 2, "top", true)];
		expect(order(decks, cardsOf("top1", "a1", "a2", "b1", "b2", "b3"), { top1: 0.8, a1: 0.9, a2: 0.2, b1: 0.95, b2: 0.1, b3: 0.5 }))
			.toEqual(["b1", "a2", "b2", "top1", "a1", "b3"]);
	});

	it("holds at every level: in order inside random inside random keeps its order through both", () => {
		const decks = [deckOf("top", 1, null, false), deckOf("a", 1, "top", false), deckOf("c", 1, "a", true)];
		expect(order(decks, cardsOf("top1", "a1", "c1", "c2"), { top1: 0.6, a1: 0.7, c1: 0.9, c2: 0.1 })).toEqual(["c1", "top1", "a1", "c2"]);
	});
});
