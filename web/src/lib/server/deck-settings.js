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
	// the days a solved tactic card waits, step by step, as typed ("14, 60, 180")
	tacticLadder: data => {
		const steps = String(data.get("ladder") ?? "").split(/[\s,]+/).filter(Boolean);
		if (steps.length < 1 || steps.length > 12 || steps.some(step => !/^\d+$/.test(step) || +step < 1 || +step > 3650)) return undefined;
		return steps.map(Number);
	}
};
const REFUSED = {
	reviewsInOrder: "Invalid choice",
	inOrder: "Invalid choice",
	retention: "Desired retention is a percent from 0.1 to 99.9, to one decimal",
	tacticLadder: "Whole days from 1 to 3650, 1 to 12 steps"
};

// One form action per setting. save(event, name, value, overwrite) stores it,
// and with overwrite (the Overwrite button) in the decks below as well; false
// when it isn't the user's to set.
const settingActions = save => Object.fromEntries(Object.keys(READ).map(name => [name, async event => {
	const data = await event.request.formData();
	const value = READ[name](data);
	if (value === undefined) return fail(400, { setting: name, settingErrors: [REFUSED[name]] });
	const overwrite = data.has("overwrite");
	if (await save(event, name, value, overwrite) === false) return fail(403, { setting: name, settingErrors: ["Not a deck of yours"] });
	return { setting: name, overwritten: overwrite };
}]));

export { settingActions }
