<script>
	import { page } from "$app/state";
	// width: the page's widest, for a page that needs more than the usual
	let { children, headerActions, width = 1000 } = $props();
</script>

<div class="page-container" style:max-width="{width}px">
	<div class="page-heading">
		<h1>{page.data.pageTitle}</h1>
		{#if headerActions}
			{@render headerActions()}
		{/if}
	</div>
	<div class="page-content">
		{@render children()}
	</div>
</div>

<style>
	.page-container {
		margin: 0 auto;
		margin-top: 25px;
		display: flex;
		flex-direction: column;
		background-color: white;
	}
	.page-heading {
		box-shadow: inset 0 -4px 6px -4px rgba(0, 0, 0, 0.2);
		padding: 20px 15px 15px 15px;
		display: flex;
		justify-content: space-between;
		align-items: center;
	}
	.page-heading:has(> :global(.index-tabs)) {
		box-shadow: none;
		border-bottom: 1px solid #c2c2c2;
	}
	.page-heading h1 {
		font-size: 1.5rem;
	}
	.page-content {
		padding: 25px;
		display: flex;
		flex-direction: column;
	}
</style>
