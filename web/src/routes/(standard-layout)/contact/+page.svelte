<script>
	let { data } = $props();
</script>

<article>
	<p>
		Write to <a href="mailto:{data.supportEmail}">{data.supportEmail}</a> about anything:
		questions, bugs, ideas, refunds or selling your own decks.
	</p>
</article>

<style>
	article {
		max-width: 70ch;
		margin: 30px 0 80px 0;
	}
	p {
		margin: 0;
		line-height: 1.5;
	}
</style>
