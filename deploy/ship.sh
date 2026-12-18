#!/bin/bash
set -euo pipefail
server=kvothe@46.224.236.132
here=$(cd "$(dirname "$0")" && pwd)
cd "$here/.."
if [ -n "$(git status --porcelain -- web deploy sql)" ]; then
	git status --short -- web deploy sql
	echo "Uncommitted changes above; commit them first, so what ships is what is in git. Nothing shipped." >&2
	exit 1
fi
cd web
log=$(mktemp)
trap 'rm -f "$log"' EXIT
if ! npx vitest run >"$log" 2>&1; then tail -40 "$log"; echo "Tests failed; nothing shipped." >&2; exit 1; fi
if ! npx svelte-check --threshold error >"$log" 2>&1; then tail -40 "$log"; echo "Type check failed; nothing shipped." >&2; exit 1; fi
docker build --pull -q --label org.opencontainers.image.revision="$(git rev-parse --short HEAD)" -t chesscards-web:latest . >/dev/null
docker save chesscards-web:latest | gzip -1 | ssh "$server" docker load
cd "$here"
rsync -a --inplace compose.yml postgres monitoring backup.sh restore-drill.sh wal-status.sh server-setup.sh roll-app.sh root-setup.sh down.html reboot-status.sh "$server:chesscards/"
rsync -a ../sql/init.sql "$server:chesscards/sql/init.sql"
ssh "$server" chesscards/server-setup.sh
