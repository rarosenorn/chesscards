#!/bin/bash
set -euo pipefail

hostnamectl set-hostname chesscards
rm -rf /opt/dist /opt/app1 /opt/obs /opt/lr-server
install -d -o caddy -g caddy -m 750 /var/log/caddy
install -D -m 644 "$(dirname "$0")/down.html" /srv/chesscards-down/index.html

hash=$(grep -oP '^\s*chesscards \K\$2[aby]\$\S+' /etc/caddy/Caddyfile 2>/dev/null || true)
if [ -z "$hash" ]; then
	read -rsp "Password for the whole site (user name: chesscards): " pw; echo
	read -rsp "Again: " pw2; echo
	[ "$pw" = "$pw2" ] || { echo "The two passwords differ, nothing changed in Caddy."; exit 1; }
	hash=$(caddy hash-password --plaintext "$pw")
	unset pw pw2
fi

[ -f /etc/caddy/Caddyfile.bytecards ] || cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bytecards
cat > /etc/caddy/Caddyfile.new <<CADDY
{
	metrics
}

(headers) {
	header {
		X-Robots-Tag "noindex, nofollow"
		Strict-Transport-Security "max-age=31536000"
		-Server
	}
}

(app-headers) {
	header {
		X-Content-Type-Options "nosniff"
		Referrer-Policy "strict-origin-when-cross-origin"
		X-Frame-Options "SAMEORIGIN"
		Permissions-Policy "camera=(), microphone=(), geolocation=()"
	}
}

chesscards.io {
	encode zstd gzip
	import headers
	import app-headers
	log {
		output file /var/log/caddy/access.log {
			roll_size 50MiB
			roll_keep 10
			roll_keep_for 720h
		}
		format json
	}
	@locked not path /api/stripe/webhook /u/s.js /u/api/send
	basic_auth @locked {
		chesscards $hash
	}
	handle /u/s.js {
		rewrite * /script.js
		reverse_proxy 127.0.0.1:3004
	}
	handle /u/api/send {
		rewrite * /api/send
		reverse_proxy 127.0.0.1:3004
	}
	handle {
		reverse_proxy 127.0.0.1:3002 127.0.0.1:3003 {
			lb_policy least_conn
			lb_try_duration 10s
			lb_try_interval 250ms
			health_uri /healthz
			health_interval 5s
			health_timeout 3s
			fail_duration 30s
		}
	}
	handle_errors 502 503 504 {
		root * /srv/chesscards-down
		rewrite * /index.html
		header Cache-Control "no-store"
		file_server
	}
}

www.chesscards.io {
	redir https://chesscards.io{uri} permanent
}

grafana.chesscards.io {
	encode zstd gzip
	import headers
	reverse_proxy 127.0.0.1:3000
}

analytics.chesscards.io {
	encode zstd gzip
	import headers
	reverse_proxy 127.0.0.1:3004
}
CADDY
caddy validate --adapter caddyfile --config /etc/caddy/Caddyfile.new
chown -R caddy:caddy /var/log/caddy
mv /etc/caddy/Caddyfile.new /etc/caddy/Caddyfile
if [ "$(systemctl show -p ActiveState --value caddy)" = reloading ]; then
	systemctl restart caddy
else
	systemctl reload caddy
fi

cat > /etc/ssh/sshd_config.d/01-keys-only.conf <<SSH
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
SSH
sshd -t
systemctl reload sshd

if [ ! -f /swapfile ]; then
	fallocate -l 2G /swapfile
	chmod 600 /swapfile
	mkswap -q /swapfile
fi
grep -qx /swapfile <<<"$(swapon --show=NAME --noheadings)" || swapon /swapfile
grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap defaults 0 0' >> /etc/fstab
echo 'vm.swappiness = 10' > /etc/sysctl.d/90-swap.conf
sysctl -q -p /etc/sysctl.d/90-swap.conf

if [ ! -f /etc/docker/daemon.json ]; then
	echo '{ "live-restore": true }' > /etc/docker/daemon.json
	systemctl reload docker
fi

rpm -q dnf-automatic >/dev/null || dnf -y -q install dnf-automatic
sed -i 's/^upgrade_type *=.*/upgrade_type = security/; s/^apply_updates *=.*/apply_updates = yes/' /etc/dnf/automatic.conf
systemctl enable --now dnf-automatic.timer

echo "Done."
