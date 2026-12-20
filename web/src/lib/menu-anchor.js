// A menu opened at a point stays at that point of the thing it was opened
// on (`anchor`). On the page it is placed in the page, so it moves with it
// however it scrolls, the bounce past either end included (the bounce is no
// scroll, and a menu moved on scroll stayed behind). In a list that scrolls
// it is pinned to the window and moved as the list scrolls (in the list it
// would be cut at its edges), out of sight while the anchor is scrolled out.
const scrollParent = el => {
	for (let at = el.parentElement; at && at !== document.body; at = at.parentElement) {
		if (/(auto|scroll)/.test(getComputedStyle(at).overflowY)) return at;
	}
	return null;
};

export const stayWith = (node, options) => {
	let anchor, dx, dy, clip;
	const place = () => {
		const box = anchor.getBoundingClientRect();
		if (!clip) {
			// where the page puts a menu at its own top left, to measure from
			node.style.position = "absolute";
			node.style.left = node.style.top = "0px";
			const origin = node.getBoundingClientRect();
			node.style.left = `${box.left + dx - origin.left}px`;
			node.style.top = `${box.top + dy - origin.top}px`;
			return;
		}
		node.style.position = "fixed";
		node.style.left = `${box.left + dx}px`;
		node.style.top = `${box.top + dy}px`;
		const view = clip.getBoundingClientRect();
		node.style.visibility = box.bottom <= view.top || box.top >= view.bottom ? "hidden" : "";
	};
	const start = ({ anchor: el, x, y }) => {
		anchor = el;
		const box = anchor.getBoundingClientRect();
		dx = x - box.left;
		dy = y - box.top;
		clip = scrollParent(anchor);
		place();
	};
	start(options);
	window.addEventListener("scroll", place, { capture: true, passive: true });
	window.addEventListener("resize", place);
	return {
		update: start,
		destroy() {
			window.removeEventListener("scroll", place, { capture: true });
			window.removeEventListener("resize", place);
		}
	};
};
