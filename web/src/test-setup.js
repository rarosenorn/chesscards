// jsdom lays nothing out and has no ResizeObserver: a stand-in that never
// fires, for components that watch their size (the drawn scrollbar). A test
// that needs it to fire puts its own in place.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
