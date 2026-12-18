import { preloadData } from "$app/navigation"

const HOVER_DELAY = 50;
const MAX_AGE = 10_000;
const NOT_A_CHANGE = ["/u/"];

let preloaded = null;
let changesInFlight = 0;

const pageKey = url => url.pathname + url.search;

const linkFrom = target => {
	const a = target?.closest?.("a[href]");
	if (!a || a.hasAttribute("download") || (a.target && a.target !== "_self")) return null;
	if (a.getAttribute("rel")?.split(/\s+/).includes("external")) return null;
	const url = new URL(a.href, location.href);
	if (url.origin !== location.origin || pageKey(url) === pageKey(location)) return null;
	return { a, url };
}

const dropPreload = () => {
	if (preloaded) clearTimeout(preloaded.expiry);
	preloaded = null;
	return preloadData(location.href).catch(() => {});
}

const preload = async url => {
	const key = pageKey(url);
	if (changesInFlight > 0 || preloaded?.key === key) return;
	await dropPreload();
	if (changesInFlight > 0 || preloaded) return;
	const record = { key };
	record.expiry = setTimeout(() => preloaded === record && dropPreload(), MAX_AGE);
	preloaded = record;
	try {
		await preloadData(url.href);
	} catch {
		if (preloaded === record) dropPreload();
	}
}

const trackChanges = () => {
	const original = window.fetch;
	window.fetch = function (input, init) {
		const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
		const url = new URL(input instanceof Request ? input.url : String(input), location.href);
		const counts = method !== "GET" && method !== "HEAD" && url.origin === location.origin &&
			!NOT_A_CHANGE.some(prefix => url.pathname.startsWith(prefix));
		if (!counts) return original.call(this, input, init);
		changesInFlight++;
		if (preloaded) dropPreload();
		return original.call(this, input, init).finally(() => {
			changesInFlight--;
			if (preloaded) dropPreload();
		});
	};
	return () => window.fetch = original;
}

const forgetPreload = () => {
	dropPreload();
}

const setupFreshPreload = () => {
	let hoverTimer;
	let hovered = null;

	const onOver = e => {
		const link = linkFrom(e.target);
		if (link?.a === hovered) return;
		clearTimeout(hoverTimer);
		hovered = link?.a ?? null;
		if (link) hoverTimer = setTimeout(() => preload(link.url), HOVER_DELAY);
	}
	const onPress = e => {
		if (e.button > 0) return;
		const link = linkFrom(e.target);
		if (link) preload(link.url);
	}

	const untrack = trackChanges();
	document.addEventListener("mouseover", onOver);
	document.addEventListener("pointerdown", onPress);
	return () => {
		clearTimeout(hoverTimer);
		untrack();
		document.removeEventListener("mouseover", onOver);
		document.removeEventListener("pointerdown", onPress);
		if (preloaded) clearTimeout(preloaded.expiry);
		preloaded = null;
	}
}

export { setupFreshPreload, forgetPreload }
