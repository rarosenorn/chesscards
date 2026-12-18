#!/bin/bash
set -euo pipefail

hostnamectl set-hostname chesscards
rm -rf /opt/dist /opt/app1 /opt/obs /opt/lr-server

read -rsp "Password for the whole site (user name: chesscards): " pw; echo
read -rsp "Again: " pw2; echo
[ "$pw" = "$pw2" ] || { echo "The two passwords differ, nothing changed in Caddy."; exit 1; }
hash=$(caddy hash-password --plaintext "$pw")
unset pw pw2

[ -f /etc/caddy/Caddyfile.bytecards ] || cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bytecards
cat > /etc/caddy/Caddyfile.new <<CADDY
chesscards.io {
	encode zstd gzip
	header {
		X-Robots-Tag "noindex, nofollow"
		Strict-Transport-Security "max-age=31536000"
		-Server
	}
	@locked not path /api/stripe/webhook
	basic_auth @locked {
		chesscards $hash
	}
	reverse_proxy 127.0.0.1:3002
}

www.chesscards.io {
	redir https://chesscards.io{uri} permanent
}
CADDY
caddy validate --adapter caddyfile --config /etc/caddy/Caddyfile.new
mv /etc/caddy/Caddyfile.new /etc/caddy/Caddyfile
systemctl reload caddy

cat > /etc/ssh/sshd_config.d/01-keys-only.conf <<SSH
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
SSH
sshd -t
systemctl reload sshd

dnf -y -q install dnf-automatic
sed -i 's/^upgrade_type *=.*/upgrade_type = security/; s/^apply_updates *=.*/apply_updates = yes/' /etc/dnf/automatic.conf
systemctl enable --now dnf-automatic.timer

echo "Done."
