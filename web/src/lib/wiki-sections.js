// The wiki's sections in the order listed: what each is called, by its
// ?section= in the URL. The first is the one shown with none given.
const WIKI_SECTIONS = [
	{ slug: "editor", title: "Editor" },
	{ slug: "shortcuts", title: "Keyboard shortcuts" },
	{ slug: "srs", title: "SRS algorithm" },
	{ slug: "cram", title: "Cram" },
	{ slug: "annotation-colors", title: "Annotation colors" },
	{ slug: "good-deck", title: "How to make a good flashcard deck" },
	{ slug: "faq", title: "FAQ" },
	{ slug: "contact", title: "Contact" }
];

const wikiSectionAt = url => WIKI_SECTIONS.find(section => section.slug === url.searchParams.get("section")) ?? WIKI_SECTIONS[0];

export { WIKI_SECTIONS, wikiSectionAt }
