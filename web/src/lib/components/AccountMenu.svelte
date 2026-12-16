<script>
	import { goto, afterNavigate } from "$app/navigation"
	import { authClient } from "$lib/auth-client.js"

	let { name = "", email = "" } = $props();

	let initial = $derived((Array.from((name || email).trim())[0] ?? "?").toUpperCase());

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
	><span class="initial" aria-hidden="true">{initial}</span></button>
	{#if open}
		<div class="menu" role="menu">
			<div class="who">
				{#if name}<span class="name">{name}</span>{/if}
				<span class="email">{email}</span>
			</div>
			<a role="menuitem" href="/profile" onclick={close}>Settings</a>
			<a role="menuitem" href="/author" onclick={close}>Author dashboard</a>
			<div class="divider" role="separator"></div>
			<button role="menuitem" onclick={logout}>Log out</button>
		</div>
	{/if}
</div>

<style>
	.account-menu {
		position: relative;
	}
	.account-toggle {
		width: 32px;
		height: 32px;
		display: grid;
		place-items: center;
		padding: 0;
		border: none;
		border-radius: 50%;
		cursor: pointer;
		font: inherit;
		font-family: var(--menu-font, inherit);
		font-size: 0.95rem;
		font-weight: 600;
		line-height: 1;
		color: var(--accent-text);
		background-color: color-mix(in srgb, var(--accent-text) 20%, transparent);
	}
	.account-toggle:hover,
	.account-toggle.open {
		background-color: color-mix(in srgb, var(--accent-text) 30%, transparent);
	}
	.menu {
		position: absolute;
		top: calc(100% + 4px);
		right: 0;
		z-index: 30;
		min-width: 200px;
		max-width: 300px;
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
	.who {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 6px 12px 10px 12px;
		margin-bottom: 4px;
		border-bottom: 1px solid #e6e6e6;
	}
	.name,
	.email {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.name {
		font-weight: 600;
		color: #333;
	}
	.email {
		font-size: 0.85rem;
		color: rgba(0, 0, 0, 0.55);
	}
	.divider {
		margin: 4px 0;
		border-top: 1px solid #e6e6e6;
	}
	:global(html[data-banner="white"]) .account-toggle {
		color: rgba(0, 0, 0, 0.75);
		background-color: #e6e6e6;
	}
	:global(html[data-banner="white"]) .account-toggle:hover,
	:global(html[data-banner="white"]) .account-toggle.open {
		color: black;
		background-color: #d6d6d6;
	}
</style>
