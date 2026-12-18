const visitorFrom = (headers, path) => {
	if (!headers) return null;
	const depth = Number(process.env.XFF_DEPTH) || 1;
	const ip = process.env.ADDRESS_HEADER
		? headers.get(process.env.ADDRESS_HEADER)?.split(",").map(part => part.trim()).at(-depth)
		: null;
	const userAgent = headers.get("user-agent");
	return ip && userAgent ? { ip, userAgent, path } : null;
}

const trackEvent = (name, data, visitor) => {
	const host = process.env.UMAMI_URL;
	const website = process.env.PUBLIC_UMAMI_WEBSITE_ID;
	if (!host || !website || !visitor) return;
	fetch(`${host}/api/send`, {
		method: "POST",
		headers: { "content-type": "application/json", "user-agent": visitor.userAgent, "x-forwarded-for": visitor.ip },
		body: JSON.stringify({
			type: "event",
			payload: { website, hostname: new URL(process.env.ORIGIN ?? "https://chesscards.io").hostname, url: visitor.path, name, data }
		}),
		signal: AbortSignal.timeout(3000)
	}).then(res => {
		if (!res.ok) console.error(`analytics event ${name} refused: ${res.status}`);
	}, err => console.error(`analytics event ${name} failed: ${err.message}`));
}

export { visitorFrom, trackEvent }
