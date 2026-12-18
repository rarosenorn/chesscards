#!/bin/bash
set -euo pipefail
server=kvothe@46.224.236.132
here=$(cd "$(dirname "$0")" && pwd)
cd "$here/../web"
docker build -q -t chesscards-web:latest . >/dev/null
docker save chesscards-web:latest | gzip -1 | ssh "$server" docker load
cd "$here"
rsync -a compose.yml postgres monitoring backup.sh restore-drill.sh wal-status.sh server-setup.sh root-setup.sh "$server:chesscards/"
rsync -a ../sql/init.sql "$server:chesscards/sql/init.sql"
ssh "$server" chesscards/server-setup.sh
