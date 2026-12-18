#!/bin/bash
set -euo pipefail
server=kvothe@46.224.236.132
ssh "$server" bash -s <<'REMOTE'
set -euo pipefail
cd chesscards
docker image inspect chesscards-web:previous >/dev/null 2>&1 || { echo "No previous version on the server." >&2; exit 1; }
docker tag chesscards-web:previous chesscards-web:latest
ROLLBACK=1 ./roll-app.sh
rev=$(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' chesscards-web:latest)
echo "Back on the previous version${rev:+ ($rev)}."
REMOTE
