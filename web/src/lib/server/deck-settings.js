import { fail } from "@sveltejs/kit"
import { retentionFromPercent } from "$lib/retention.js"

// The settings a deck and the user have alike (components/DeckSettings.svelte),
// as their forms send them: each name's value read from the form, undefined
// when it is none.
const orderChoice = data => new Map([["in-order", true], ["mixed", false]]).get(data.get("value"));
const READ = {
	reviewsInOrder: orderChoice,
	inOrder: orderChoice,
	retention: data => retentionFromPercent(data.get("retention")) ?? undefined,
	// the days a solved puzzle card waits, step by step, as typed ("14, 60, 180")
	puzzleLadder: data => {
		const steps = String(data.get("ladder") ?? "").split(/[\s,]+/).filter(Boolean);
		if (steps.length < 1 || steps.length > 12 || steps.some(step => !/^\d+$/.test(step) || +step < 1 || +step > 3650)) return undefined;
		return steps.map(Number);
	}
};
const REFUSED = {
	reviewsInOrder: "Invalid choice",
	inOrder: "Invalid choice",
	retention: "Desired retention is a percent from 0.1 to 99.9, to one decimal",
	puzzleLadder: "Whole days from 1 to 3650, 1 to 12 steps"
};

// One form action per setting, save(event, name, value) storing it, and one
// for the Overwrite button: overwrite(event, names) writes these settings, as
// they are saved, to the decks below. Both false when it isn't the user's to
// set.
const settingActions = (save, overwrite) => ({ ...Object.fromEntries(Object.keys(READ).map(name => [name, async event => {
	const data = await event.request.formData();
	const value = READ[name](data);
	if (value === undefined) return fail(400, { setting: name, settingErrors: [REFUSED[name]] });
	if (await save(event, name, value) === false) return fail(403, { setting: name, settingErrors: ["Not a deck of yours"] });
	return { setting: name };
}])),
	overwrite: async event => {
		const names = [...new Set((await event.request.formData()).getAll("setting"))];
		if (names.length === 0 || !names.every(name => Object.hasOwn(READ, name))) return fail(400, { setting: "overwrite", settingErrors: ["Invalid choice"] });
		if (await overwrite(event, names) === false) return fail(403, { setting: "overwrite", settingErrors: ["Not a deck of yours"] });
		return { setting: "overwrite", overwritten: true };
	}
});

export { settingActions }
