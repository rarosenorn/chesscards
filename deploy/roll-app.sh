#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"

pages_ok() {
	local port=$1 bad="" code p
	for p in / /login /register /marketplace /why-flashcards /wiki /privacy /terms; do
		code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "http://127.0.0.1:$port$p" || true)
		[ "$code" = 200 ] || bad="$bad $p ($code)"
	done
	code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "http://127.0.0.1:$port/my-flashcards" || true)
	case $code in 302|303|307) ;; *) bad="$bad /my-flashcards ($code)" ;; esac
	[ -z "$bad" ] || { echo "pages failing on port $port:$bad" >&2; return 1; }
}

wait_healthy() {
	for i in $(seq 1 90); do
		[ "$(docker inspect -f '{{.State.Health.Status}}' "chesscards-$1-1")" = healthy ] && return 0
		sleep 1
	done
	echo "$1 did not become healthy" >&2
	return 1
}

if [ "${ROLLBACK:-}" != 1 ]; then
	running=$(docker inspect -f '{{.Image}}' chesscards-app-a-1 2>/dev/null || true)
	new=$(docker image inspect -f '{{.Id}}' chesscards-web:latest)
	[ -n "$running" ] && [ "$running" != "$new" ] && docker tag "$running" chesscards-web:previous
fi

docker compose up -d --no-deps app-a
if ! wait_healthy app-a || ! pages_ok 3002; then
	if docker image inspect chesscards-web:previous >/dev/null 2>&1; then
		docker tag chesscards-web:previous chesscards-web:latest
		docker compose up -d --no-deps app-a
		wait_healthy app-a || true
		echo "The new version failed on app-a, so app-a is back on the previous version and app-b was not touched. Nothing changed for visitors." >&2
	fi
	exit 1
fi
docker compose up -d --no-deps app-b
wait_healthy app-b
pages_ok 3003
docker image prune -f >/dev/null
