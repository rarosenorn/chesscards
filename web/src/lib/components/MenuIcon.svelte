<script>
	let { name } = $props();
</script>

<svg class="menu-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
	{#if name === "edit"}
		<path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" />
	{:else if name === "move"}
<path d="M3 5h6l2 2.5h10V20H3z" stroke-linejoin="miter" /><path d="M7.5 13.75h8.5M12.5 10.25l3.5 3.5-3.5 3.5" />
	{:else if name === "copy"}
		<rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" />
	{:else if name === "flatten"}
<path d="M3 5h6l2 2.5h10V20H3z" stroke-linejoin="miter" /><path d="M12 17.75v-8M8.5 13.25l3.5-3.5 3.5 3.5" />
	{:else if name === "create"}
<path d="M3 5h6l2 2.5h10V20H3z" stroke-linejoin="miter" /><path d="M12 9.75v8M8 13.75h8" />
	{:else if name === "delete"}
		<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
	{:else if name === "settings"}
		<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" /><circle cx="15" cy="6" r="2" /><circle cx="9" cy="12" r="2" /><circle cx="17" cy="18" r="2" />
	{:else if name === "dashboard"}
		<path d="M4 20h16M7 16v-5M12 16V6M17 16v-8" />
	{:else if name === "logout"}
		<path d="M10 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4" /><path d="M15 16l4-4-4-4M19 12H9" />
	{/if}
</svg>
