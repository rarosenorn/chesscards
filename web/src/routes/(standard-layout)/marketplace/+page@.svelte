<script>
	import StandardLayout from "$lib/components/StandardLayout.svelte"
	import SideMenu from "$lib/components/SideMenu.svelte"
	import { markedUrl } from "$lib/marked-url.js"
	import ReviewCounts from "$lib/components/ReviewCounts.svelte"
	import { formatPrice } from "$lib/money.js"

	let { data } = $props();

	// the categories (a deck's theme, in the code and database)
	let category = $derived(markedUrl(url => url.pathname === "/marketplace").searchParams.get("category"));
	let themeItems = $derived([
		{ href: "/marketplace", label: "All", current: !category },
		...data.themes.map(theme => ({
			href: `/marketplace?category=${theme}`,
			label: theme[0].toUpperCase() + theme.slice(1),
			current: category === theme
		}))
	]);
</script>

<div class="marketplace-layout">
	<div class="theme-nav">
		<SideMenu title="Categories" items={themeItems} />
	</div>
	<div class="page-column">
		<StandardLayout>
			<div class="marketplace-grid-container">
				{#each data.mpDecks as mpDeck (mpDeck.id)}
					<a href="/marketplace/{mpDeck.slug}" class="deck-card" class:owned={mpDeck.owned}>
						<img class="thumbnail" src="/marketplace/{mpDeck.slug}/thumbnail" alt={mpDeck.name} />
						<div class="card-body">
							<p class="deck-name">{mpDeck.name}</p>
							<p class="deck-author">by {mpDeck.author}</p>
							<div class="deck-meta">
								<span>{mpDeck.cardCount} cards</span>
								{#if mpDeck.reviewCount > 0}
									<ReviewCounts reviewCount={mpDeck.reviewCount} recommendCount={mpDeck.recommendCount} />
								{/if}
								<!-- a deck that is yours has no price to you -->
								<span class="price" class:owned={mpDeck.owned} class:free={!mpDeck.owned && Number(mpDeck.price) === 0}>
									{mpDeck.owned ? "Owned" : formatPrice(mpDeck.price)}
								</span>
							</div>
						</div>
					</a>
				{/each}
			</div>
		</StandardLayout>
	</div>
</div>

<style>
	/* the deck column is centered in the viewport; the side columns absorb
	   the rest, with the category list sitting at the right edge of the left
	   one. Where the window is too narrow for both, the left column keeps the
	   list's width and the deck column moves over. */
	.marketplace-layout {
		display: grid;
		grid-template-columns: minmax(max-content, 1fr) minmax(0, 1000px) 1fr;
		gap: 20px;
		/* the list keeps off the window's edge */
		padding-inline: 20px;
	}
	/* the card's top (25px) and its heading strip (71px): level with the
	   top of the decks' area */
	.theme-nav {
		margin-top: 96px;
		align-self: start;
		justify-self: end;
	}
	.page-column {
		min-width: 0;
	}
	.marketplace-grid-container {
		display: grid;
		grid-template-columns: repeat(3, 306px);
		gap: 16px;
		align-content: start;
	}
	.deck-card {
		display: flex;
		flex-direction: column;
		text-decoration: none;
		color: inherit;
		background-color: white;
		border: 1px solid rgba(0, 0, 0, 0.08);
		border-radius: 10px;
		overflow: hidden;
		box-shadow: rgba(0, 0, 0, 0.05) 0px 1px 3px 0px;
		transition: box-shadow 150ms, transform 150ms;
	}
	.deck-card:hover {
		box-shadow: rgba(0, 0, 0, 0.12) 0px 4px 14px 0px;
		transform: translateY(-2px);
	}
	.thumbnail {
		width: 100%;
		/* a little off the top and bottom of the 3:2 picture */
		aspect-ratio: 8 / 5;
		object-fit: cover;
		transition: opacity 150ms;
	}
	/* yours already: seen at a glance, and still a deck to open */
	.deck-card.owned:not(:hover, :focus-visible) .thumbnail {
		opacity: 0.55;
	}
	.card-body {
		flex: 1;
		display: flex;
		flex-direction: column;
		padding: 9px 12px;
	}
	.deck-name {
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	/* who made it, under its name: a marketplace is bought from by author */
	.deck-author {
		font-size: 0.85rem;
		color: rgba(0, 0, 0, 0.55);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.deck-meta {
		display: flex;
		align-items: center;
		gap: 14px;
		font-size: 0.85rem;
		color: rgba(0, 0, 0, 0.55);
	}
	.price {
		margin-left: auto;
		font-weight: 600;
		font-size: 0.9rem;
		color: black;
	}
	.price.free {
		color: var(--accent);
	}
	/* the Owned label's green, without its box */
	.price.owned {
		color: #5a8a2a;
	}
</style>
