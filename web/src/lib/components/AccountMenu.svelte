<script>
	import { goto, afterNavigate } from "$app/navigation"
	import { authClient } from "$lib/auth-client.js"
	import MenuIcon from "$lib/components/MenuIcon.svelte"

	let { email = "" } = $props();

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
		aria-label="Account"
		aria-haspopup="menu"
		aria-expanded={open}
		onclick={() => open = !open}
	>
		<svg class="person" viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
			<circle cx="12" cy="12" r="10.2" fill="none" stroke="currentColor" stroke-width="1.6" />
			<circle cx="12" cy="9.6" r="3.6" fill="currentColor" />
			<path d="M5.4 18.6c1.4-2.4 3.9-3.8 6.6-3.8s5.2 1.4 6.6 3.8A9.3 9.3 0 0 1 12 21.3a9.3 9.3 0 0 1-6.6-2.7z" fill="currentColor" />
		</svg>
		<svg class="chevron" viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
			<path d="M2.5 4.5 6 8l3.5-3.5" />
		</svg>
	</button>
	{#if open}
		<div class="menu menu-panel" role="menu">
			<div class="who">{email}</div>
			<a role="menuitem" href="/profile" onclick={close}><MenuIcon name="settings" />Settings</a>
			<a role="menuitem" href="/author" onclick={close}><MenuIcon name="dashboard" />Author dashboard</a>
			<div class="menu-separator" role="separator"></div>
			<button role="menuitem" onclick={logout}><MenuIcon name="logout" />Log out</button>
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
		gap: 4px;
		padding: 4px 6px;
		border: none;
		border-radius: 999px;
		background: none;
		cursor: pointer;
		color: color-mix(in srgb, var(--accent-text) 85%, transparent);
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
		min-width: 220px;
		max-width: 300px;
	}
	.who {
		padding: 6px 10px 8px 10px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.85rem;
		color: rgba(0, 0, 0, 0.55);
	}
	:global(html[data-banner="white"]) .account-toggle {
		color: rgba(0, 0, 0, 0.6);
	}
	:global(html[data-banner="white"]) .account-toggle:hover,
	:global(html[data-banner="white"]) .account-toggle.open {
		color: rgba(0, 0, 0, 0.85);
	}
</style>
