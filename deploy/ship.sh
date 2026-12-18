#!/bin/sh
set -eu
server=kvothe@46.224.236.132
cd "$(dirname "$0")/../web"
docker build -q -t chesscards-web:latest .
docker save chesscards-web:latest | gzip -1 | ssh "$server" docker load
ssh "$server" 'cd ~/chesscards && docker compose up -d && docker image prune -f'
