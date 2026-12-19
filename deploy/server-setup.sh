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
gen app-db-password 24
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
grep -q '^APP_PGPASSWORD=' .env || echo "APP_PGPASSWORD=$(cat secrets/app-db-password)" >> .env

set -a; . ./.env; set +a
: "${ALERT_EMAIL:?ALERT_EMAIL missing from .env}"
: "${HEALTHCHECKS_URL:?HEALTHCHECKS_URL (the healthchecks.io ping URL) missing from .env}"

db_sum=$(sha256sum < postgres/Dockerfile)
if [ "$db_sum" != "$(cat secrets/db-image.sum 2>/dev/null)" ] || ! docker image inspect chesscards-postgres:18 >/dev/null 2>&1; then
	docker compose build -q db
	echo "$db_sum" > secrets/db-image.sum
fi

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

docker compose exec -T db psql -q -U postgres -d "$PGDATABASE" -v ON_ERROR_STOP=1 -v pw="$(cat secrets/monitor-password)" \
	-v apppw="$(cat secrets/app-db-password)" -v db="$PGDATABASE" <<'SQL'
select pg_reload_conf() as reloaded \gset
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
select 'create role app login' where not exists (select from pg_roles where rolname = 'app') \gexec
alter role app with password :'apppw';
alter database :"db" owner to app;
do $$
declare r record;
begin
	for r in
		select c.oid::regclass as rel from pg_class c join pg_namespace n on n.oid = c.relnamespace
		where n.nspname = 'public' and c.relowner <> 'app'::regrole and c.relkind in ('r', 'p', 'v', 'm', 'f')
			and not exists (select from pg_depend d where d.objid = c.oid and d.deptype = 'e')
	loop
		execute format('alter table %s owner to app', r.rel);
	end loop;
	for r in
		select c.oid::regclass as rel from pg_class c join pg_namespace n on n.oid = c.relnamespace
		where n.nspname = 'public' and c.relowner <> 'app'::regrole and c.relkind = 'S'
			and not exists (select from pg_depend d where d.objid = c.oid and d.deptype in ('a', 'i', 'e'))
	loop
		execute format('alter sequence %s owner to app', r.rel);
	end loop;
	for r in
		select p.oid::regprocedure as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
		where n.nspname = 'public' and p.proowner <> 'app'::regrole
			and not exists (select from pg_depend d where d.objid = p.oid and d.deptype = 'e')
	loop
		execute format('alter routine %s owner to app', r.fn);
	end loop;
	for r in
		select t.oid::regtype as ty from pg_type t join pg_namespace n on n.oid = t.typnamespace
		where n.nspname = 'public' and t.typowner <> 'app'::regrole and t.typtype in ('e', 'd')
			and not exists (select from pg_depend d where d.objid = t.oid and d.deptype = 'e')
	loop
		execute format('alter type %s owner to app', r.ty);
	end loop;
end $$;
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
if ! grep -q '"label"' <<<"$(docker compose exec -T -u postgres db pgbackrest --stanza=chesscards --output=json info)"; then
	./backup.sh full
fi

image=chesscards-web:latest
docker image inspect chesscards-web:new >/dev/null 2>&1 && image=chesscards-web:new
docker run --rm --network chesscards_default -e PGHOST=db -e PGPORT=5432 -e PGUSER=app -e PGPASSWORD="$APP_PGPASSWORD" -e PGDATABASE="$PGDATABASE" \
	"$image" node scripts/migrate.js

./roll-app.sh

crontab - <<CRON
30 2 * * 0 $PWD/backup.sh full 2>&1 | logger -t chesscards-backup
30 2 * * 1-6 $PWD/backup.sh diff 2>&1 | logger -t chesscards-backup
17 3 * * * $PWD/backup.sh dump 2>&1 | logger -t chesscards-backup
0 5 * * 1 $PWD/restore-drill.sh 2>&1 | logger -t chesscards-restore-drill
* * * * * $PWD/wal-status.sh 2>&1 | logger -t chesscards-wal-status
23 * * * * $PWD/reboot-status.sh 2>&1 | logger -t chesscards-reboot-status
CRON
echo "server set up"
