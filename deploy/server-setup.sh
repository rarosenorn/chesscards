#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
mkdir -p secrets backups
install -d -m 755 monitoring/textfile

gen() { [ -s "secrets/$1" ] || openssl rand -hex "$2" > "secrets/$1"; }
gen pgbackrest-cipher-pass 32
gen monitor-password 24
gen grafana-admin-password 16
gen umami-db-password 24
gen umami-app-secret 32
gen umami-2fa-key 32
gen umami-admin-password 16
[ -s secrets/umami-website-id ] || cat /proc/sys/kernel/random/uuid > secrets/umami-website-id
chmod 644 secrets/monitor-password secrets/grafana-admin-password
cat > secrets/umami.env <<UMAMI
DATABASE_URL=postgresql://umami:$(cat secrets/umami-db-password)@db:5432/umami
APP_SECRET=$(cat secrets/umami-app-secret)
TWO_FACTOR_ENCRYPTION_KEY=$(cat secrets/umami-2fa-key)
UMAMI
grep -q '^PUBLIC_UMAMI_WEBSITE_ID=' .env || echo "PUBLIC_UMAMI_WEBSITE_ID=$(cat secrets/umami-website-id)" >> .env

set -a; . ./.env; set +a
: "${ALERT_EMAIL:?ALERT_EMAIL missing from .env}"
: "${HEALTHCHECKS_URL:?HEALTHCHECKS_URL (the healthchecks.io ping URL) missing from .env}"

docker compose build -q db

rm -rf secrets/pg-staging && mkdir secrets/pg-staging
sed "s|\${CIPHER_PASS}|$(cat secrets/pgbackrest-cipher-pass)|" postgres/pgbackrest.conf.tmpl > secrets/pg-staging/pgbackrest.conf
cp secrets/storagebox secrets/storagebox.pub secrets/known_hosts secrets/pg-staging/
docker run --rm -v "$PWD/secrets:/s" --entrypoint sh chesscards-postgres:18 -c \
	'install -d -o 999 -g 999 -m 700 /s/pg && install -o 999 -g 999 -m 600 /s/pg-staging/* /s/pg/ && rm -rf /s/pg-staging'

sed -e "s|\${SMTP_USER}|$SMTP_USER|" -e "s|\${SMTP_PASSWORD}|$SMTP_PASSWORD|" -e "s|\${ALERT_EMAIL}|$ALERT_EMAIL|" -e "s|\${HEALTHCHECKS_URL}|$HEALTHCHECKS_URL|" \
	monitoring/alertmanager.yml.tmpl > secrets/alertmanager.yml
chmod 644 secrets/alertmanager.yml

docker compose up -d --remove-orphans db prometheus alertmanager node-exporter blackbox cadvisor postgres-exporter loki alloy grafana
docker compose exec -T db sh -c 'until pg_isready -q -U postgres; do sleep 1; done'
docker compose kill -s HUP prometheus alertmanager blackbox >/dev/null
sum=$(cat monitoring/loki.yml monitoring/config.alloy | sha256sum)
if [ "$sum" != "$(cat secrets/log-config.sum 2>/dev/null)" ]; then
	docker compose restart loki alloy >/dev/null
	echo "$sum" > secrets/log-config.sum
fi

docker compose exec -T db psql -q -U postgres -d "$PGDATABASE" -v ON_ERROR_STOP=1 -v pw="$(cat secrets/monitor-password)" <<'SQL'
create extension if not exists pg_stat_statements;
select 'create role monitor login' where not exists (select from pg_roles where rolname = 'monitor') \gexec
alter role monitor with password :'pw';
grant pg_monitor to monitor;
create table if not exists "rateLimit" (
	"id" uuid not null primary key,
	"key" text not null unique,
	"count" integer not null,
	"lastRequest" bigint not null
);
SQL
docker compose exec -T db psql -q -U postgres -d postgres -v ON_ERROR_STOP=1 -v pw="$(cat secrets/umami-db-password)" <<'SQL'
select 'create role umami login' where not exists (select from pg_roles where rolname = 'umami') \gexec
alter role umami with password :'pw';
select 'create database umami owner umami' where not exists (select from pg_database where datname = 'umami') \gexec
SQL

docker compose up -d umami
for i in $(seq 1 120); do
	[ "$(docker inspect -f '{{.State.Health.Status}}' chesscards-umami-1)" = healthy ] && break
	[ "$i" = 120 ] && { echo "umami did not become healthy" >&2; exit 1; }
	sleep 1
done
docker compose exec -T db psql -q -U postgres -d umami -v ON_ERROR_STOP=1 \
	-v hash="$(caddy hash-password --plaintext "$(cat secrets/umami-admin-password)")" -v site="$(cat secrets/umami-website-id)" <<'SQL'
update "user" set password = :'hash'
	where username = 'admin' and password = '$2b$10$BUli0c.muyCW1ErNJc3jL.vFRFtFJWrT8/GcR4A.sUdCznaXiqFXa';
insert into website (website_id, name, domain, user_id, created_by)
	select :'site', 'Chesscards', 'chesscards.io', user_id, user_id from "user" where username = 'admin'
	on conflict do nothing;
SQL

docker compose exec -T -u postgres db pgbackrest --stanza=chesscards --log-level-console=warn stanza-create
docker compose exec -T -u postgres db pgbackrest --stanza=chesscards --log-level-console=warn check
if ! docker compose exec -T -u postgres db pgbackrest --stanza=chesscards --output=json info | grep -q '"label"'; then
	./backup.sh full
fi

docker compose run --rm --no-deps -T app-a node scripts/migrate.js

for s in app-a app-b; do
	docker compose up -d --no-deps "$s"
	for i in $(seq 1 90); do
		[ "$(docker inspect -f '{{.State.Health.Status}}' "chesscards-$s-1")" = healthy ] && break
		[ "$i" = 90 ] && { echo "$s did not become healthy" >&2; exit 1; }
		sleep 1
	done
done
docker image prune -f >/dev/null

crontab - <<CRON
30 2 * * 0 $PWD/backup.sh full 2>&1 | logger -t chesscards-backup
30 2 * * 1-6 $PWD/backup.sh diff 2>&1 | logger -t chesscards-backup
17 3 * * * $PWD/backup.sh dump 2>&1 | logger -t chesscards-backup
0 5 * * 1 $PWD/restore-drill.sh 2>&1 | logger -t chesscards-restore-drill
* * * * * $PWD/wal-status.sh 2>&1 | logger -t chesscards-wal-status
CRON
echo "server set up"
