// A menu opened at a point stays at that point of the thing it was opened
// on (`anchor`) while the page, or a list the anchor is in, scrolls; it is
// out of sight while the anchor is scrolled out of its list.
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
		node.style.left = `${box.left + dx}px`;
		node.style.top = `${box.top + dy}px`;
		const view = clip?.getBoundingClientRect();
		node.style.visibility = view && (box.bottom <= view.top || box.top >= view.bottom) ? "hidden" : "";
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
