#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p backups
f=backups/chesscards-$(date -u +%Y%m%d-%H%M%S).dump
trap 'rm -f "$f.part"' EXIT
docker compose exec -T db pg_dump -U postgres -Fc chesscards > "$f.part"
mv "$f.part" "$f"
find backups -name 'chesscards-*.dump' -mtime +13 -delete
echo "$(date -u +%FT%TZ) $f $(du -h "$f" | cut -f1)"
