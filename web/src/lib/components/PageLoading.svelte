<script>
	import { navigating } from "$app/state"

	const DELAY = 400;
	const loading = $derived(Boolean(navigating.to));

	$effect(() => {
		if (!loading) return;
		const timer = setTimeout(() => document.documentElement.classList.add("page-loading"), DELAY);
		return () => {
			clearTimeout(timer);
			document.documentElement.classList.remove("page-loading");
		};
	});
</script>
