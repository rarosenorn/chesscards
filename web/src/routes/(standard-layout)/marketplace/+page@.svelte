<script>
	import StandardLayout from "$lib/components/StandardLayout.svelte"
	import SideMenu from "$lib/components/SideMenu.svelte"
	import ReviewCounts from "$lib/components/ReviewCounts.svelte"
	import OwnedBadge from "$lib/components/OwnedBadge.svelte"
	import { formatPrice } from "$lib/money.js"

	let { data } = $props();

	// each category's color in the list of them (a deck's theme, in the
	// code and database); one not given one is grey, as All is
	const THEME_COLORS = { openings: "blue", endgames: "yellow", tactics: "teal", strategy: "purple", checkmates: "green" };
	let themeItems = $derived([
		{ href: "/marketplace", label: "All", color: "grey", current: !data.activeTheme },
		...data.themes.map(theme => ({
			href: `/marketplace?category=${theme}`,
			label: theme[0].toUpperCase() + theme.slice(1),
			color: THEME_COLORS[theme],
			current: data.activeTheme === theme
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
					<a href="/marketplace/{mpDeck.slug}" class="deck-card">
						<img class="thumbnail" src="/marketplace/{mpDeck.slug}/thumbnail" alt={mpDeck.name} />
						<div class="card-body">
							<p class="deck-name">{mpDeck.name}</p>
							<p class="deck-author">by {mpDeck.author}</p>
							<p class="deck-meta">
								<span>{mpDeck.cardCount} cards</span>
								{#if mpDeck.reviewCount > 0}
									<ReviewCounts reviewCount={mpDeck.reviewCount} recommendCount={mpDeck.recommendCount} />
								{/if}
							</p>
							<div class="card-footer">
								<span class="theme-chip">{mpDeck.theme}</span>
								{#if mpDeck.owned}
									<span class="owned-badge"><OwnedBadge /></span>
								{/if}
								<span class="price" class:free={Number(mpDeck.price) === 0} class:owned={mpDeck.owned}>
									{formatPrice(mpDeck.price)}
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
		gap: 30px;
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
		grid-template-columns: repeat(3, 300px);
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
		aspect-ratio: 3 / 2;
		object-fit: cover;
	}
	.card-body {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 10px 12px 12px 12px;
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
		justify-content: space-between;
		align-items: center;
		gap: 5px;
		font-size: 0.85rem;
		color: rgba(0, 0, 0, 0.55);
	}
	.card-footer {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-top: auto;
		padding-top: 8px;
	}
	.theme-chip {
		font-size: 0.75rem;
		font-weight: 500;
		text-transform: capitalize;
		color: #35618e;
		background-color: var(--accent-subtle);
		border-radius: 999px;
		padding: 2px 10px;
	}
	/* the deck is yours already: the label, pushed over to the price */
	.owned-badge {
		margin-left: auto;
		margin-right: 10px;
	}
	.price {
		font-weight: 600;
		font-size: 0.9rem;
	}
	.price.free {
		color: var(--accent);
	}
	/* no longer a price to you */
	.price.owned {
		color: rgba(0, 0, 0, 0.4);
	}
</style>
