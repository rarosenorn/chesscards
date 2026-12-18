#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
name=chesscards-restore-drill
cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; docker volume rm -f "$name" >/dev/null 2>&1 || true; }
cleanup
trap cleanup EXIT
start=$(date +%s)

docker volume create "$name" >/dev/null
docker run --rm -v "$name:/var/lib/postgresql" -v "$PWD/secrets/pg:/etc/pgbackrest:ro" --entrypoint bash chesscards-postgres:18 -c \
	'install -d -o postgres -g postgres -m 700 /var/lib/postgresql/18/docker && gosu postgres pgbackrest --stanza=chesscards --archive-mode=off --log-level-console=warn restore'

docker run -d --name "$name" -v "$name:/var/lib/postgresql" -v "$PWD/secrets/pg:/etc/pgbackrest:ro" \
	-v "$PWD/postgres/postgresql.conf:/etc/postgresql/postgresql.conf:ro" chesscards-postgres:18 \
	postgres -c config_file=/etc/postgresql/postgresql.conf -c archive_mode=off -c shared_buffers=128MB >/dev/null

for i in $(seq 1 900); do
	[ "$(docker exec "$name" psql -U postgres -Atc 'select not pg_is_in_recovery()' 2>/dev/null)" = t ] && break
	[ "$i" = 900 ] && { echo "restore drill: recovery did not finish in 15 minutes" >&2; exit 1; }
	sleep 1
done

q="select (select count(*) from information_schema.tables where table_schema = 'public') || ' ' || (select count(*) from \"user\")"
read -r live_tables live_users < <(docker compose exec -T db psql -U postgres -d chesscards -Atc "$q")
read -r drill_tables drill_users < <(docker exec "$name" psql -U postgres -d chesscards -Atc "$q")
if [ "$drill_tables" != "$live_tables" ] || [ $((drill_users * 100)) -lt $((live_users * 99)) ]; then
	echo "restore drill: restored copy differs (tables $drill_tables vs $live_tables, users $drill_users vs $live_users)" >&2
	exit 1
fi

umask 022
{
	printf 'chesscards_backup_last_success_timestamp_seconds{kind="drill"} %s\n' "$(date +%s)"
	printf 'chesscards_restore_drill_duration_seconds %s\n' "$(( $(date +%s) - start ))"
} > monitoring/textfile/backup_drill.prom.tmp
mv monitoring/textfile/backup_drill.prom.tmp monitoring/textfile/backup_drill.prom
echo "restore drill passed: $drill_tables tables, $drill_users users, $(( $(date +%s) - start )) s"
