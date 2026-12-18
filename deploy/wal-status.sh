#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
failing=$(docker compose exec -T db psql -U postgres -Atc \
	"select (last_failed_time is not null and last_failed_time > coalesce(last_archived_time, 'epoch'))::int from pg_stat_archiver")
umask 022
printf 'chesscards_wal_archive_failing %s\n' "$failing" > monitoring/textfile/wal.prom.tmp
mv monitoring/textfile/wal.prom.tmp monitoring/textfile/wal.prom
