import { preloadData, goto } from "$app/navigation"

const HOVER_DELAY = 50;
const MAX_AGE = 30_000;
const NOT_A_CHANGE = ["/u/"];

let preloaded = null;
let lastChange = 0;
let changesInFlight = 0;

const pageKey = url => url.pathname + url.search;

const isFresh = record =>
	changesInFlight === 0 && lastChange <= record.at && Date.now() - record.at < MAX_AGE;

const linkFrom = target => {
	const a = target?.closest?.("a[href]");
	if (!a || a.hasAttribute("download") || (a.target && a.target !== "_self")) return null;
	if (a.getAttribute("rel")?.split(/\s+/).includes("external")) return null;
	const url = new URL(a.href, location.href);
	if (url.origin !== location.origin || pageKey(url) === pageKey(location)) return null;
	return { a, url };
}

const dropPreload = () => preloadData(location.href).catch(() => {});

const preload = async url => {
	const key = pageKey(url);
	if (preloaded?.key === key && isFresh(preloaded)) return;
	const record = { key, at: Date.now() };
	preloaded = record;
	await dropPreload();
	if (preloaded !== record) return;
	try {
		await preloadData(url.href);
	} catch {
		if (preloaded === record) preloaded = null;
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
		lastChange = Date.now();
		return original.call(this, input, init).finally(() => {
			changesInFlight--;
			lastChange = Date.now();
		});
	};
	return () => window.fetch = original;
}

const forgetPreload = () => {
	preloaded = null;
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
	const onClick = e => {
		if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
		const link = linkFrom(e.target);
		if (!link || preloaded?.key !== pageKey(link.url) || isFresh(preloaded)) return;
		e.preventDefault();
		preloaded = null;
		goto(link.url.href, { invalidateAll: true });
	}

	const untrack = trackChanges();
	document.addEventListener("mouseover", onOver);
	document.addEventListener("pointerdown", onPress);
	document.addEventListener("click", onClick, true);
	return () => {
		clearTimeout(hoverTimer);
		untrack();
		document.removeEventListener("mouseover", onOver);
		document.removeEventListener("pointerdown", onPress);
		document.removeEventListener("click", onClick, true);
		preloaded = null;
	}
}

export { setupFreshPreload, forgetPreload }
