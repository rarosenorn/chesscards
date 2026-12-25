<script>
	import { goto, afterNavigate } from "$app/navigation"
	import { authClient } from "$lib/auth-client.js"
	import MenuIcon from "$lib/components/MenuIcon.svelte"
	import { zen } from "$lib/zen-state.svelte.js"

	let { email = "" } = $props();

	let open = $state(false);
	let toggle;
	// in zen mode the bars stay while the menu is open, as for the deck
	// switcher's (zen-state.svelte.js), so the pointer can go down to Log out
	$effect(() => {
		zen.choosing = open;
		return () => { zen.choosing = false };
	});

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
		<svg class="person" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">
			<circle cx="12" cy="12" r="10.2" />
			<circle cx="12" cy="9.8" r="3.6" />
			<path d="M6 20.25a6 6 0 0 1 12 0" />
		</svg>
		<svg class="chevron" viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
			<path d="M2.5 4.5 6 8l3.5-3.5" />
		</svg>
	</button>
	{#if open}
		<div class="menu menu-panel" role="menu">
			<div class="who">{email}</div>
			<div class="menu-separator" role="separator"></div>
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
		color: rgba(0, 0, 0, 0.6);
	}
	.account-toggle:hover,
	.account-toggle.open {
		color: rgba(0, 0, 0, 0.85);
	}
	.menu {
		position: absolute;
		top: calc(100% + 23.5px);
		right: 0;
		z-index: 30;
		min-width: 220px;
		max-width: 300px;
	}
	.who {
		padding: 4px 8px;
		line-height: 24px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.8rem;
		color: #6d6d6d;
	}
</style>
