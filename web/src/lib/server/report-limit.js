const HOUR = 60 * 60 * 1000;
const PER_HOUR = 5;
const sent = new Map();

// Whether a report may be sent for all of the keys (who sends it, the email
// it is confirmed to), and counts it if so. Reports need no account and send
// email, so without this anyone could flood an inbox. Kept in memory, by
// each app process for itself.
const takeReport = (keys, now = Date.now()) => {
	for (const [key, times] of sent) {
		const recent = times.filter(time => now - time < HOUR);
		if (recent.length) sent.set(key, recent);
		else sent.delete(key);
	}
	if (keys.some(key => (sent.get(key)?.length ?? 0) >= PER_HOUR)) return false;
	for (const key of keys) sent.set(key, [...(sent.get(key) ?? []), now]);
	return true;
}

export { takeReport }
