<script>
	import { setContext, onMount } from "svelte"
	import { afterNavigate } from "$app/navigation"
	import { page, navigating } from "$app/state"
	import { setupFreshPreload, forgetPreload } from "$lib/fresh-preload.js"
	import { pageTitle } from "$lib/page-title.js"
	import { zenHidden } from "$lib/zen-state.svelte.js"
	import { browser } from "$app/environment"
	import { SCHEME_KEY, FONT_KEY, readPreview, applySchemeVars, applyFontVar } from "$lib/design-preview.js"
	import favicon from '$lib/assets/favicon.svg';
	import { env } from "$env/dynamic/public"
	import Logo from "$lib/assets/Logo.svelte"
	import ModalHost from "$lib/components/ModalHost.svelte"
	import GlobalTooltip from "$lib/components/GlobalTooltip.svelte"
	import PageLoading from "$lib/components/PageLoading.svelte"
	import AccountMenu from "$lib/components/AccountMenu.svelte"
	import { DEFAULT_BOARD_PREFS } from "$lib/board-prefs.js"
	import { TABLE_DEFAULT } from "$lib/browse-table.js"
	import { DEFAULT_ROLLOVER_HOUR, TZ_COOKIE } from "$lib/rollover.js"
	import "../reset.css"
	import "../app.css"

	let { children, data } = $props();

	onMount(setupFreshPreload);

	const goingTo = href => navigating.to?.url.pathname === href && page.url.pathname !== href;
	afterNavigate(forgetPreload);

	// every chessboard in the app reads the user's board preferences from here
	// (a getter so consumers stay reactive to profile changes)
	setContext("boardPrefs", () => data.boardPrefs ?? DEFAULT_BOARD_PREFS);

	// The hour a study day begins, read wherever a due date is (study, and the
	// deck list's counts on the server).
	setContext("rolloverHour", () => data.rolloverHour ?? DEFAULT_ROLLOVER_HOUR);

	// How wide the Browse tab's list is. The divider sets it here, above the
	// decks, so the next deck opened has it before the server is asked again.
	let browseTableWidth = $derived(data.browseTableWidth ?? TABLE_DEFAULT);
	setContext("browseTable", {
		get width() { return browseTableWidth },
		set width(width) { browseTableWidth = width }
	});

	// ...and the zone it is read in, which only the browser knows. The server
	// renders the deck list's counts and has no one to ask, so the browser
	// leaves its zone in a cookie for the next request. It is rewritten on
	// every load, so landing in another country moves the boundary with you.
	if (browser) {
		try {
			const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
			if (zone) document.cookie = `${TZ_COOKIE}=${encodeURIComponent(zone)}; path=/; max-age=31536000; samesite=lax`;
		} catch {
			// no zone means the server falls back to its own, which is what it
			// did before there was a cookie at all
		}
	}

	// design tryouts (/design): a scheme or menu font being
	// tried rides along on every page until reset there
	if (browser) {
		const scheme = readPreview(SCHEME_KEY);
		if (scheme?.accent) applySchemeVars(scheme);
		const font = readPreview(FONT_KEY);
		if (font?.family) applyFontVar(font.family);
	}
</script>

<svelte:head>
	<title>{pageTitle({ route: page.route.id, data: page.data, url: page.url, error: page.error, status: page.status })}</title>
	<link rel="icon" href={favicon} />
	{#if env.PUBLIC_UMAMI_WEBSITE_ID}
		<script defer src="/u/s.js" data-website-id={env.PUBLIC_UMAMI_WEBSITE_ID} data-host-url="/u" data-before-send="umamiBeforeSend" data-exclude-hash="true" data-performance="true"></script>
	{/if}
</svelte:head>

<div class="layout" class:zen={zenHidden()} class:footer-below={page.url.pathname === "/my-flashcards"}>
	<div id="topbar" class:zen-hidden={zenHidden()}>
		<div class="left-nav">
			<a id="logo-anchor-tag" href="/"><Logo /><span class="wordmark">Chesscards</span></a>
			<nav>
				{#each [
					["/my-flashcards", "My flashcards"],
					["/marketplace", "Marketplace"],
					["/why-flashcards", "Why flashcards?"],
					["/wiki", "Wiki"]
				] as [href, label]}
					<a {href} class:pending={goingTo(href)}>{label}</a>
				{/each}
			</nav>
		</div>
		<div class="right-nav">
			{#if data.user?.email}
				<AccountMenu email={data.user.email} />
			{:else}
				<a class="nav-link" class:pending={goingTo("/login")} href="/login">Log in</a>
				<a class="std-btn register" href="/register">Register</a>
			{/if}
		</div>
	</div>
	<main>
		{@render children()}
	</main>
	<footer class:zen-hidden={zenHidden()}>
		<a href="/terms">Terms</a>
		<a href="/privacy">Privacy</a>
		<a href="/credits">Credits</a>
		<a href="/wiki?section=contact">Contact</a>
	</footer>
</div>
<ModalHost />
<GlobalTooltip />
<PageLoading />

<style>
	.layout {
		display: flex;
		flex-direction: column;
		/* the bar, main and the footer fill the window together, main taking
		   what the others leave: on a short page the footer sits at the
		   window's bottom. The +1px is deliberate: a document that fits
		   exactly cannot be overscrolled, so the browser's bounce at the top
		   and bottom never fires. */
		min-height: calc(100dvh + 1px);
		/* both bars over a study card: this one and the deck's own. What the
		   card subtracts from the window before sizing its board. */
		--study-chrome: 110px;
	}
	/* these size themselves to the window */
	.layout:has(main > :global(.browse-container)),
	.layout:has(main > :global(.picker-container)) {
		min-height: 0;
	}
	/* My flashcards fills the window under the bar (72px) by itself: the
	   footer is there on scrolling down */
	.layout.footer-below main {
		min-height: calc(100dvh - 72px);
	}
	.layout.zen {
		--study-chrome: 0px;
	}
	/* zen mode: the bar leaves the flow outright, so the page rises into the
	   room it held. The peek puts it straight back — the layout that returns
	   is the ordinary one, spacing and all (see zen-state.svelte.js) */
	#topbar.zen-hidden {
		display: none;
	}
	#topbar {
		height: 72px;
		background-color: white;
		border-bottom: 1px solid rgba(0, 0, 0, 0.12);
		display: flex;
		justify-content: space-between;
		box-sizing: border-box;
		border-right: 1px solid rgba(0, 0, 0, 0.2);
		padding: 4px 50px;
		.left-nav {
			margin-top: 4px;
			display: flex;
			gap: 22px;
			align-items: center;
			#logo-anchor-tag {
				display: flex;
				align-items: center;
				text-decoration: none;
				color: rgba(0, 0, 0, 0.85);
				position: relative;
				bottom: 2px;

				/* the wordmark wears Inter bold, shipped with the app (app.css). It
				   sits 1px low: centred by its box it looks high next to the mark. */
				.wordmark {
					margin-left: 7px;
					position: relative;
					top: 1px;
					font-family: "Inter Wordmark", sans-serif;
					font-weight: 700;
					letter-spacing: -0.02em;
					font-size: 1.65rem;
				}
			}
		}
		.right-nav {
			display: flex;
			align-items: center;
			gap: 6px;
			/* level with the menu */
			.nav-link,
			.register {
				position: relative;
				top: 1px;
			}
			.nav-link {
				padding: 8px;
				color: rgba(0, 0, 0, 0.65);
				text-decoration: none;
				font-family: var(--menu-font, "Manrope"), sans-serif;
				font-weight: 600;
			}
			.nav-link:hover,
			.nav-link.pending {
				color: rgba(0, 0, 0, 0.9);
				text-decoration: underline;
			}
			/* the accent with the darker bottom edge of the grey buttons: the one
			   button new visitors should notice */
			.register {
				border-color: var(--accent);
				border-bottom: 2px solid #2f5b80;
				background-color: var(--accent);
				color: var(--accent-text);
				text-decoration: none;
			}
			.register:hover {
				border-color: var(--accent-hover) var(--accent-hover) #274d6d;
				background-color: var(--accent-hover);
			}
		}
		nav {
			display: flex;
			gap: 4px;
			position: relative;
			bottom: 1px;
			a {
				padding: 12px 8px;
				color: rgba(0, 0, 0, 0.65);
				text-decoration: none;
				font-family: var(--menu-font, "Manrope"), sans-serif;
				font-weight: 600;
			}
			a:hover,
			a.pending {
				color: rgba(0, 0, 0, 0.9);
				text-decoration: underline;
			}
		}
	}
	/* under every page but those sized to the window: a study session, Browse
	   and the sample card picker */
	footer {
		display: flex;
		justify-content: center;
		margin: 0 30px;
		padding: 13px 0;
		background-color: #efefef;
		font-size: 0.9rem;
		line-height: 1;
		a {
			padding: 0 9px;
			color: rgba(0, 0, 0, 0.5);
			text-decoration: none;
		}
		a + a {
			border-left: 1px solid rgba(0, 0, 0, 0.2);
		}
		a:hover {
			color: rgba(0, 0, 0, 0.9);
			text-decoration: underline;
		}
	}
	footer.zen-hidden,
	.layout:has(main :global(.flashcard-btn-row)) footer,
	.layout:has(main :global(.deck-done)) footer,
	.layout:has(main > :global(.browse-container)) footer,
	.layout:has(main > :global(.picker-container)) footer {
		display: none;
	}
	main {
		background-color: #efefef;
		/* room under a page that scrolls anyway. The study page is sized to
		   fit the window instead, so it takes the small version (below) —
		   100px of empty ground under the card is exactly the scroll nobody
		   asked for. */
		padding-bottom: 100px;
		position: relative;
		flex-grow: 1;
		flex-shrink: 1;
		flex-basis: auto;
	}
</style>
