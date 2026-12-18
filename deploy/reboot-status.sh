#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
needed=0
dnf -q needs-restarting -r >/dev/null 2>&1 || needed=$?
[ "$needed" = 1 ] || needed=0
umask 022
printf 'chesscards_reboot_required %s\n' "$needed" > monitoring/textfile/reboot.prom.tmp
mv monitoring/textfile/reboot.prom.tmp monitoring/textfile/reboot.prom
