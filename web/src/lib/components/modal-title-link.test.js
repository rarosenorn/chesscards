import { it, expect } from "vitest"
import { mount, unmount, tick, createRawSnippet } from "svelte"
import ModalHost from "./ModalHost.svelte"
import { confirmModal, settleModal } from "$lib/modals.svelte.js"

it("links a popup's title to its page in a new tab, and starts on the chosen option, not on the link", async () => {
	HTMLDialogElement.prototype.showModal ??= function () { this.open = true };
	HTMLDialogElement.prototype.close ??= function () { this.open = false; this.dispatchEvent(new Event("close")) };
	const target = document.createElement("div");
	document.body.append(target);
	const host = mount(ModalHost, { target });
	const body = createRawSnippet(() => ({ render: () => `<div><input type="radio" name="a"><input type="radio" name="a" id="chosen" checked></div>` }));

	const asked = confirmModal({ title: "Cram", titleHref: "/wiki?section=cram", body });
	await tick();
	const link = target.querySelector("h2 a");
	expect(link.textContent).toBe("Cram");
	expect(link.getAttribute("href")).toBe("/wiki?section=cram");
	expect(link.target).toBe("_blank");
	expect(document.activeElement.id).toBe("chosen");
	settleModal(false);
	expect(await asked).toBe(false);

	confirmModal({ title: "Plain" });
	await tick();
	expect(target.querySelector("h2 a")).toBe(null);
	expect(target.querySelector("h2").textContent).toBe("Plain");
	settleModal(false);
	unmount(host);
	target.remove();
});
