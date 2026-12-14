<script>
	import { goto, afterNavigate } from "$app/navigation"
	import { authClient } from "$lib/auth-client.js"

	let open = $state(false);
	let toggle;

	const close = () => { open = false };
	// it lives in the top bar, across pages: a page left by Back, a link
	// elsewhere or a redirect leaves it shut
	afterNavigate(close);

	const logout = async () => {
		close();
		await authClient.signOut();
		await goto("/login", { invalidateAll: true });
	}

	const handleKeyDown = e => {
		if (e.key === "Escape" && open) {
			close();
			toggle?.focus();
			e.preventDefault();
		}
	}
</script>

<svelte:window
	onkeydown={handleKeyDown}
	onmousedown={e => { if (open && !e.target.closest?.(".account-menu")) close() }}
/>

<div class="account-menu">
	<button
		bind:this={toggle}
		class="account-toggle"
		class:open
		aria-haspopup="menu"
		aria-expanded={open}
		onclick={() => open = !open}
	>Account</button>
	{#if open}
		<div class="menu" role="menu">
			<a role="menuitem" href="/profile" onclick={close}>Settings</a>
			<a role="menuitem" href="/author" onclick={close}>Author dashboard</a>
			<button role="menuitem" onclick={logout}>Log out</button>
		</div>
	{/if}
</div>

<style>
	.account-menu {
		position: relative;
	}
	.account-toggle {
		display: flex;
		align-items: center;
		gap: 7px;
		padding: 8px;
		border: none;
		background: none;
		cursor: pointer;
		font: inherit;
		font-family: var(--menu-font, inherit);
		font-weight: 600;
		color: color-mix(in srgb, var(--accent-text) 85%, transparent);
	}
	.account-toggle::after {
		content: "";
		width: 9px;
		height: 9px;
		background-color: currentColor;
		clip-path: polygon(0 17%, 100% 17%, 50% 83%);
	}
	.account-toggle:hover,
	.account-toggle.open {
		color: var(--accent-text);
	}
	.menu {
		position: absolute;
		top: calc(100% + 4px);
		right: 0;
		z-index: 30;
		min-width: 200px;
		display: flex;
		flex-direction: column;
		background-color: white;
		border: 1px solid #ccc;
		border-radius: 4px;
		box-shadow: rgba(0, 0, 0, 0.15) 0 2px 8px;
		padding: 4px;
	}
	.menu a,
	.menu button {
		display: block;
		padding: 6px 12px;
		border: none;
		background: none;
		font: inherit;
		text-align: left;
		white-space: nowrap;
		color: #404040;
		text-decoration: none;
		cursor: pointer;
	}
	.menu a:hover,
	.menu button:hover {
		background-color: #f0f0f0;
	}
	:global(html[data-banner="white"]) .account-toggle {
		color: rgba(0, 0, 0, 0.65);
	}
	:global(html[data-banner="white"]) .account-toggle:hover,
	:global(html[data-banner="white"]) .account-toggle.open {
		color: rgba(0, 0, 0, 0.9);
	}
</style>
