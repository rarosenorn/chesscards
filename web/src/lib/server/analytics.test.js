import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { readFileSync } from "node:fs"
import { visitorFrom, trackEvent } from "./analytics.js"

const headers = values => new Headers(values);

describe("the visitor behind a request", () => {
	beforeEach(() => {
		vi.stubEnv("ADDRESS_HEADER", "X-Forwarded-For");
		vi.stubEnv("XFF_DEPTH", "1");
	});
	afterEach(() => vi.unstubAllEnvs());

	it("is the address the proxy added and the browser's user agent", () => {
		expect(visitorFrom(headers({ "x-forwarded-for": "6.6.6.6, 1.2.3.4", "user-agent": "Firefox" }), "/register"))
			.toEqual({ ip: "1.2.3.4", userAgent: "Firefox", path: "/register" });
	});

	it("is unknown without a proxy address, a user agent or headers", () => {
		expect(visitorFrom(headers({ "user-agent": "Firefox" }), "/")).toBeNull();
		expect(visitorFrom(headers({ "x-forwarded-for": "1.2.3.4" }), "/")).toBeNull();
		expect(visitorFrom(undefined, "/")).toBeNull();
		vi.stubEnv("ADDRESS_HEADER", "");
		expect(visitorFrom(headers({ "x-forwarded-for": "1.2.3.4", "user-agent": "Firefox" }), "/")).toBeNull();
	});
});

describe("an analytics event", () => {
	const visitor = { ip: "1.2.3.4", userAgent: "Firefox", path: "/marketplace/deck" };
	let fetch;
	beforeEach(() => {
		fetch = vi.fn(async () => new Response("{}"));
		vi.stubGlobal("fetch", fetch);
		vi.stubEnv("UMAMI_URL", "http://umami:3000");
		vi.stubEnv("PUBLIC_UMAMI_WEBSITE_ID", "site-1");
		vi.stubEnv("ORIGIN", "https://chesscards.io");
	});
	afterEach(() => {
		vi.unstubAllEnvs();
		vi.unstubAllGlobals();
	});

	it("goes to Umami as the visitor, so it joins their visit", () => {
		trackEvent("purchase", { revenue: 9.99, currency: "USD" }, visitor);
		const [url, init] = fetch.mock.lastCall;
		expect(url).toBe("http://umami:3000/api/send");
		expect(init.headers).toMatchObject({ "user-agent": "Firefox", "x-forwarded-for": "1.2.3.4" });
		expect(JSON.parse(init.body)).toEqual({
			type: "event",
			payload: { website: "site-1", hostname: "chesscards.io", url: "/marketplace/deck", name: "purchase", data: { revenue: 9.99, currency: "USD" } }
		});
	});

	it("is not sent without Umami, a website or a visitor", () => {
		trackEvent("signup", {}, null);
		vi.stubEnv("UMAMI_URL", "");
		trackEvent("signup", {}, visitor);
		vi.stubEnv("UMAMI_URL", "http://umami:3000");
		vi.stubEnv("PUBLIC_UMAMI_WEBSITE_ID", "");
		trackEvent("signup", {}, visitor);
		expect(fetch).not.toHaveBeenCalled();
	});

	it("never throws when Umami is down", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		fetch.mockRejectedValueOnce(new Error("connect ECONNREFUSED"));
		expect(() => trackEvent("signup", {}, visitor)).not.toThrow();
		await vi.waitFor(() => expect(error).toHaveBeenCalledWith("analytics event signup failed: connect ECONNREFUSED"));
		error.mockRestore();
	});
});

describe("what the tracker sends from the browser", () => {
	const shell = readFileSync("src/app.html", "utf8");
	new Function(shell.match(/<script>([\s\S]*?)<\/script>/)[1])();
	const send = payload => window.umamiBeforeSend("event", { ...payload });

	it("drops query parameters other than campaign tags, and the fragment", () => {
		expect(send({ url: "https://chesscards.io/reset-password?token=secret&utm_source=newsletter#top" }).url)
			.toBe("https://chesscards.io/reset-password?utm_source=newsletter");
		expect(send({ url: "/marketplace/checkout-complete?session_id=cs_123" }).url).toBe("/marketplace/checkout-complete");
	});

	it("keeps only where a referrer came from, not its query", () => {
		expect(send({ url: "/", referrer: "https://www.google.com/search?q=private+search" }).referrer).toBe("https://www.google.com/search");
		expect(send({ url: "/", referrer: "/login?redirect=/x" }).referrer).toBe("/login");
		expect(send({ url: "/" }).referrer).toBeUndefined();
	});

	it("leaves out the page's title, which names people's own decks", () => {
		expect(send({ url: "/", title: "My secret prep: Study - Chesscards" }).title).toBe("");
	});
});
