// Promise-based app modals, rendered by ModalHost (mounted once in the root
// layout). Module-level state is safe here despite SSR sharing: modals are
// only ever opened from client-side interaction handlers.
const modalState = $state({ current: null });

const open = options => new Promise(resolve => {
	modalState.current = { ...options, resolve };
});

// Yes/no question; resolves true on confirm, false on cancel/Esc/backdrop.
// `body` is a snippet of the asker's own, drawn under the message: the
// choices that go with a yes, bound to the asker's state. `width`, in px,
// for a body that needs more room than the usual 420. `tall`: a body whose
// length changes as it is used (a tree opening and closing) stands still at
// a fixed tall height, scrolling within it, its title and buttons in place.
// `titleHref`: a page about it, which the title links to in a new tab, so
// the question stays open.
const confirmModal = ({ title, titleHref, message, body, width, tall = false, confirmLabel = "OK", cancelLabel = "Cancel", danger = false }) =>
	open({ kind: "confirm", title, titleHref, message, body, width, tall, confirmLabel, cancelLabel, danger });

// Destructive confirmation: the confirm button unlocks only after the user
// types requiredText exactly.
const typedConfirmModal = ({ title, message, requiredText, confirmLabel = "Delete", cancelLabel = "Cancel" }) =>
	open({ kind: "typed", title, message, requiredText, confirmLabel, cancelLabel, danger: true });

// Something to know, with only OK to answer it.
const noticeModal = ({ title, message }) =>
	open({ kind: "notice", title, message, confirmLabel: "OK" });

const settleModal = result => {
	modalState.current?.resolve(result);
	modalState.current = null;
};

export { modalState, confirmModal, typedConfirmModal, noticeModal, settleModal }
