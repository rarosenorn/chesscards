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
	for _ in $(seq 1 90); do
		[ "$(docker inspect -f '{{.State.Health.Status}}' "chesscards-$1-1")" = healthy ] && return 0
		sleep 1
	done
	echo "$1 did not become healthy" >&2
	return 1
}

wait_caddy() {
	local metric="caddy_reverse_proxy_upstreams_healthy{upstream=\"127.0.0.1:$1\"}" metrics
	for _ in $(seq 1 40); do
		metrics=$(curl -s --max-time 2 http://127.0.0.1:2019/metrics || true)
		grep -qF "$metric " <<<"$metrics" || { sleep 6; return 0; }
		grep -qxF "$metric $2" <<<"$metrics" && return 0
		sleep 0.5
	done
	echo "Caddy did not see port $1 as $([ "$2" = 1 ] && echo healthy || echo drained) within 20 s" >&2
	[ "$2" = 0 ]
}

replace() {
	local service=$1 port=$2
	if [ "$(docker inspect -f '{{.State.Running}}' "chesscards-$service-1" 2>/dev/null)" = true ]; then
		docker exec "chesscards-$service-1" touch /tmp/drain
		wait_caddy "$port" 0
	fi
	docker compose up -d --no-deps --force-recreate "$service"
}

if docker image inspect chesscards-web:new >/dev/null 2>&1; then
	current=$(docker image inspect -f '{{.Id}}' chesscards-web:latest 2>/dev/null || true)
	if [ -n "$current" ] && [ "$current" != "$(docker image inspect -f '{{.Id}}' chesscards-web:new)" ]; then
		docker tag chesscards-web:latest chesscards-web:previous
	fi
	docker tag chesscards-web:new chesscards-web:latest
	docker rmi chesscards-web:new >/dev/null
fi

replace app-a 3002
if ! wait_healthy app-a || ! pages_ok 3002; then
	if docker image inspect chesscards-web:previous >/dev/null 2>&1; then
		docker tag chesscards-web:previous chesscards-web:latest
		docker compose up -d --no-deps --force-recreate app-a
		{ wait_healthy app-a && wait_caddy 3002 1; } || true
		echo "The new version failed on app-a, so app-a is back on the previous version and app-b was not touched. Nothing changed for visitors." >&2
	fi
	exit 1
fi
wait_caddy 3002 1 || { echo "Stopped before touching app-b, which still serves the previous version." >&2; exit 1; }
replace app-b 3003
wait_healthy app-b
pages_ok 3003
wait_caddy 3003 1
docker image prune -f >/dev/null
