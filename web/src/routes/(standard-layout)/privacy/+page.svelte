<script>
	let { data } = $props();
</script>

<article>
	<p class="draft">Draft, to be reviewed before launch.</p>

	<h2>Who is responsible</h2>
	<p>
		Chesscards is run by Jakobsen Software, which is responsible for your data. Questions and
		requests: {data.supportEmail}.
	</p>

	<h2>What we keep, and why</h2>
	<p>
		<strong>Your account:</strong> your email, display name and password (stored only in a form
		that can't be turned back into the password). If you sign in with Google or Lichess, they
		send us your email and name. We need these to run your account.
	</p>
	<p>
		<strong>Your studying:</strong> your decks, cards, reviews and settings, so the app can
		show them and schedule your cards.
	</p>
	<p>
		<strong>Purchases:</strong> what you bought, the price, the VAT and your country (VAT
		depends on it). Your card details go to Stripe; we never see them.
	</p>
	<p>
		<strong>Authors:</strong> the name and email you give for payouts by Wise.
	</p>
	<p>
		<strong>Marketplace reviews</strong> are public and show your display name.
	</p>
	<p>
		<strong>Security:</strong> your IP address and browser with each sign-in, and our servers'
		logs of requests (IP address, page, browser), to keep accounts safe and fix errors.
	</p>

	<h2>Visitor statistics</h2>
	<p>
		We count visits with Umami, which runs on our own server. It sets no cookies and stores
		nothing in your browser. Your IP address is used only to work out your country and an
		anonymous visitor code that changes every month; the address itself isn't kept. Nothing
		is shared with anyone else.
	</p>

	<h2>Cookies</h2>
	<p>
		Only the ones the site needs to work: one that keeps you signed in, and one with your
		time zone, so your study day starts at your local time. No advertising or tracking cookies.
	</p>

	<h2>Who else handles your data</h2>
	<p>
		Hetzner hosts our servers in Germany and our backups in Finland. Postmark sends our
		emails. Stripe handles payments, Wise pays authors, and Google or Lichess sign you in if
		you choose them. Namecheap hosts our support mailbox. Where data goes outside the EU,
		it is covered by the safeguards the GDPR requires.
	</p>

	<h2>How long we keep it</h2>
	<p>
		Your account and studying until you delete your account. After that, it stays in our
		encrypted backups for up to 5 weeks. Purchase records are kept for 5 years, as Danish
		bookkeeping law requires. Server logs are kept for 30 days.
	</p>

	<h2>Your rights</h2>
	<p>
		You can ask for a copy of your data, have it corrected, or have it deleted; you can delete
		your account yourself from your profile. You can also object to how we use it. Email
		{data.supportEmail}. If you think we handle your data wrongly, you can complain to the
		Danish Data Protection Agency (Datatilsynet).
	</p>
</article>

<style>
	article {
		max-width: 70ch;
		margin: 30px 0 80px 0;
	}
	h2 {
		font-size: 1.05rem;
		margin: 24px 0 6px 0;
	}
	p {
		margin: 0 0 12px 0;
		line-height: 1.5;
	}
	.draft {
		color: rgba(0, 0, 0, 0.55);
		font-size: 0.85rem;
	}
</style>
