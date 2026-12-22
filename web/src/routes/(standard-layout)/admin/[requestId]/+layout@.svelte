<script>
	import { page } from "$app/state"
	import { markedUrl } from "$lib/marked-url.js"

	let { data, children } = $props();

	const paths = ["description", "browse"];
	const names = ["Marketplace view", "Browse"];
	let tabsUrl = $derived(markedUrl(url => paths.some(path => url.pathname === `/admin/${page.params.requestId}/${path}`)));
</script>

<div class="review-nav-container page-chrome">
	<div class="breadcrumbs">
		<a href="/admin">Admin</a>
		<span>{"->"}</span>
		<span>{data.request.name}</span>
	</div>
	<div class="index-tabs">
		{#each paths as path, i}
			<a
				href="/admin/{page.params.requestId}/{path}"
				aria-current={tabsUrl.pathname === `/admin/${page.params.requestId}/${path}`}
			>
				{names[i]}
			</a>
		{/each}
	</div>
</div>

{@render children()}

<style>
	.review-nav-container {
		display: flex;
		border-bottom: 1px solid #c2c2c2;
		align-items: center;
		padding-top: 10px;
		padding-left: 30px;
		padding-right: 30px;
		gap: 20px;
	}
	.breadcrumbs a {
		color: black;
	}
	.breadcrumbs a:hover {
		color: blue;
	}
</style>
