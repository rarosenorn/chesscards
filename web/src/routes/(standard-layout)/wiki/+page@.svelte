<script>
	// The wiki is one page with a section list to the left of it, outside the
	// page's own card as the marketplace's categories are: a section is chosen in
	// the URL (?section=), so a section can be linked and the back button
	// walks them. FAQ lives here now — it used to be its own top
	// nav entry, which put a handful of questions on the same footing as the
	// whole marketplace.
	import { page } from "$app/state"
	import StandardLayout from "$lib/components/StandardLayout.svelte"
	import SideMenu from "$lib/components/SideMenu.svelte"
	import { markedUrl } from "$lib/marked-url.js"
	import Faq from "./Faq.svelte"
	import Editor from "./Editor.svelte"
	import Srs from "./Srs.svelte"
	import Cram from "./Cram.svelte"
	import AnnotationColors from "./AnnotationColors.svelte"
	import Shortcuts from "./Shortcuts.svelte"
	import GoodDeck from "./GoodDeck.svelte"

	const sections = [
		{ slug: "editor", title: "Editor", component: Editor },
		{ slug: "shortcuts", title: "Keyboard shortcuts", component: Shortcuts },
		{ slug: "srs", title: "SRS algorithm", component: Srs },
		{ slug: "cram", title: "Cram", component: Cram },
		{ slug: "annotation-colors", title: "Annotation colors", component: AnnotationColors },
		{ slug: "good-deck", title: "How to make a good flashcard deck", component: GoodDeck },
		{ slug: "faq", title: "FAQ", component: Faq }
	];

	const sectionAt = url => sections.find(s => s.slug === url.searchParams.get("section")) ?? sections[0];
	let current = $derived(sectionAt(page.url));
	let marked = $derived(sectionAt(markedUrl(url => url.pathname === "/wiki")));
</script>

<div class="wiki-layout">
	<div class="wiki-nav">
		<SideMenu title="Contents" items={sections.map(section => ({
			href: `?section=${section.slug}`,
			label: section.title,
			current: section.slug === marked.slug
		}))} />
	</div>
	<div class="page-column">
		<StandardLayout>
			<article class="wiki-body">
				<h2>{current.title}</h2>
				<current.component />
			</article>
		</StandardLayout>
	</div>
</div>

<style>
	/* As the marketplace lays itself out: the page's column is centred in
	   the window and the side columns take the rest, the section list
	   sitting at the right edge of the left one. Where the window is too
	   narrow for both, the left column keeps the list's width and the page
	   moves over. */
	.wiki-layout {
		display: grid;
		grid-template-columns: minmax(max-content, 1fr) minmax(0, 1000px) 1fr;
		gap: 20px;
		/* the list keeps off the window's edge */
		padding-inline: 20px;
	}
	/* the card's top (25px) and its heading strip (71px): level with the
	   top of the page's content, as the marketplace's list is */
	.wiki-nav {
		margin-top: 96px;
		align-self: start;
		justify-self: end;
	}
	.page-column {
		min-width: 0;
	}
	.wiki-body h2 {
		margin: 0 0 14px 0;
		font-size: 1.2rem;
	}
	/* the sections are their own components, so their prose is styled from
	   here: one reading measure and rhythm whatever the section */
	.wiki-body :global(p),
	.wiki-body :global(ul),
	.wiki-body :global(dl) {
		max-width: 70ch;
	}
	.wiki-body :global(h3) {
		margin: 26px 0 8px 0;
		font-size: 1rem;
	}
	.wiki-body :global(p) {
		margin: 0 0 10px 0;
		line-height: 1.55;
		color: #333;
	}
	.wiki-body :global(ul) {
		margin: 0 0 10px 0;
		padding-left: 22px;
		line-height: 1.55;
		color: #333;
	}
	.wiki-body :global(li) {
		margin-bottom: 3px;
	}
	.wiki-body :global(a) {
		color: var(--accent);
	}
</style>
