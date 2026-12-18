#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
kind=${1:-}
box=u756578@u756578.your-storagebox.de
case $kind in
	full|diff)
		docker compose exec -T -u postgres db pgbackrest --stanza=chesscards --type="$kind" backup
		;;
	dump)
		mkdir -p backups
		f=backups/chesscards-$(date -u +%Y%m%d-%H%M%S).dump.enc
		trap 'rm -f "$f.part"' EXIT
		docker compose exec -T db pg_dump -U postgres -Fc chesscards \
			| openssl enc -aes-256-cbc -pbkdf2 -salt -pass file:secrets/pgbackrest-cipher-pass > "$f.part"
		mv "$f.part" "$f"
		find backups -name 'chesscards-*' -mtime +13 -delete
		rsync -a --delete -e "ssh -p 23 -i secrets/storagebox -o UserKnownHostsFile=secrets/known_hosts -o BatchMode=yes" backups/ "$box:dumps/"
		;;
	*)
		echo "usage: $0 full|diff|dump" >&2
		exit 2
		;;
esac
umask 022
printf 'chesscards_backup_last_success_timestamp_seconds{kind="%s"} %s\n' "$kind" "$(date +%s)" > "monitoring/textfile/backup_$kind.prom.tmp"
mv "monitoring/textfile/backup_$kind.prom.tmp" "monitoring/textfile/backup_$kind.prom"
echo "$kind backup done"
