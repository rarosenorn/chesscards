<script>
	import { goto } from "$app/navigation"
	import { page } from "$app/state"
	import { authClient, isUnreachable } from "$lib/auth-client.js"
	import SocialSignIn from "$lib/components/SocialSignIn.svelte"

	let email = $state("");
	let password = $state("");
	let errors = $state([]);
	let unverified = $state(false);
	let submitting = $state(false);
	let askingCode = $state(false);
	let useBackupCode = $state(false);
	let code = $state("");

	const redirectTo = $derived(page.url.searchParams.get("redirect_to") ?? "/my-flashcards");

	// in place of this page, so the back button doesn't lead to it
	const enter = () => goto(redirectTo, { invalidateAll: true, replaceState: true });

	const submit = async () => {
		errors = [];
		unverified = false;
		submitting = true;
		const { data, error } = await authClient.signIn.email({ email, password });
		submitting = false;
		if (data?.twoFactorRedirect) {
			askingCode = true;
			return;
		}
		if (!error) {
			await enter();
			return;
		}
		if (error.status === 403) {
			// signed up but never clicked the verification link
			unverified = true;
		} else {
			errors = [error.message ?? "Invalid email or password"];
		}
	}

	const submitCode = async () => {
		errors = [];
		submitting = true;
		const verify = useBackupCode ? authClient.twoFactor.verifyBackupCode : authClient.twoFactor.verifyTotp;
		const { error } = await verify({ code: code.trim() });
		submitting = false;
		if (!error) {
			await enter();
			return;
		}
		if (error.code === "INVALID_CODE" || error.code === "INVALID_BACKUP_CODE") {
			errors = [useBackupCode ? "That backup code doesn't work" : "Wrong code"];
		} else if (error.code === "ACCOUNT_TEMPORARILY_LOCKED") {
			errors = ["Too many wrong codes. Try again later."];
		} else if (isUnreachable(error)) {
			errors = [error.message];
		} else {
			askingCode = false;
			code = "";
			errors = ["The login timed out. Enter your password again."];
		}
	}

	const resendVerification = async () => {
		const { error } = await authClient.sendVerificationEmail({ email, callbackURL: "/my-flashcards" });
		if (error) {
			errors = [error.message ?? "Could not send the email. Please try again."];
			return;
		}
		unverified = false;
		errors = ["Verification email sent. Check your inbox"];
	}
</script>

<div class="register-and-login-container">
	<h1>Log in</h1>
	{#if !askingCode}
		<SocialSignIn verb="Log in" callbackURL={redirectTo} onError={message => errors = [message]} />
	{/if}
	{#if errors.length > 0}
		<ul class="errors">
			{#each errors as error}
				<li>{error}</li>
			{/each}
		</ul>
	{/if}
	{#if unverified}
		<p class="unverified">
			Your email isn't verified yet.
			<button type="button" class="link-btn" onclick={resendVerification}>Resend verification email</button>
		</p>
	{/if}
	{#if askingCode}
		<form onsubmit={e => { e.preventDefault(); submitCode(); }}>
			<label for="code">
				{useBackupCode ? "Backup code" : "Code from your authenticator app"}
				<!-- svelte-ignore a11y_autofocus -->
				<input
					name="code"
					id="code"
					bind:value={code}
					required
					autofocus
					autocomplete="one-time-code"
					inputmode={useBackupCode ? "text" : "numeric"}
				>
			</label>
			<button
				type="button"
				class="link-btn switch-code"
				onclick={() => { useBackupCode = !useBackupCode; code = ""; errors = []; }}
			>
				{useBackupCode ? "Use the authenticator app" : "Use a backup code"}
			</button>
			<button class="std-btn" type="submit" disabled={submitting}>Log in</button>
		</form>
	{:else}
		<form onsubmit={e => { e.preventDefault(); submit(); }}>
			<label for="email">
				Email
				<input name="email" id="email" type="email" bind:value={email} required autocomplete="email">
			</label>
			<label for="password">
				Password
				<input name="password" id="password" type="password" bind:value={password} required autocomplete="current-password">
			</label>
			<a class="forgot" href="/forgot-password">Forgot password?</a>
			<button class="std-btn" type="submit" disabled={submitting}>Log in</button>
		</form>
	{/if}
</div>

<style>
	.register-and-login-container {
		border-radius: 10px;
		border: 1px solid rgba(0, 0, 0, 0.08);
		box-shadow: 0 8px 24px rgba(0, 0, 0, 0.08);
		background-color: white;
		padding: 32px 36px 24px 36px;
		margin: auto;
		margin-top: 100px;
		width: 400px;
		box-sizing: border-box;

		h1 {
			margin: 0 0 18px 0;
			font-size: 1.5rem;
		}

		.errors {
			color: red;
			padding-left: 16px;
			margin: 0 0 12px 0;
			font-size: 0.9rem;
		}

		.unverified {
			margin: 0 0 12px 0;
			font-size: 0.9rem;
			color: rgba(0, 0, 0, 0.7);
		}

		.link-btn {
			border: none;
			background: none;
			padding: 0;
			color: var(--accent);
			text-decoration: underline;
			cursor: pointer;
			font-size: inherit;
		}

		form {
			display: flex;
			flex-direction: column;
			gap: 14px;

			label {
				display: flex;
				flex-direction: column;
				gap: 5px;
				font-size: 0.92rem;
				color: rgba(0, 0, 0, 0.7);
			}

			input {
				border: 1px solid rgba(0, 0, 0, 0.25);
				border-radius: 4px;
				padding: 9px 10px;
				font-size: 1rem;
			}
			input:focus {
				outline: 2px solid var(--accent);
				outline-offset: -1px;
			}

			.switch-code {
				align-self: end;
				margin-top: -6px;
				font-size: 0.85rem;
			}

			.forgot {
				align-self: end;
				margin-top: -6px;
				font-size: 0.85rem;
				color: rgba(0, 0, 0, 0.6);
			}
			.forgot:hover {
				color: black;
			}

			button[type="submit"] {
				margin-top: 8px;
				padding: 9px 0;
				font-size: 1rem;
			}
			button[type="submit"]:disabled {
				opacity: 0.7;
			}
		}

	}
</style>
