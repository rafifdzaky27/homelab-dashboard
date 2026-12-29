#!/bin/bash
# Installs or updates the dashboard on a Linux machine with Docker, Python 3.11+ and passwordless sudo.
#
# Usage: deploy/deploy.sh user@monitoring            collector, page and web server
#        deploy/deploy.sh --sender user@tailnet-host  Tailscale sender
#
# Reads pribadi/ (not in the repository): collector.toml, links.caddy, sender.json and, optionally,
# pictures in perangkat/. Extra ssh options go in SSH_OPTS. The previous version is kept in
# /var/backups/homelab-dashboard-<time>.tar.gz on the target.
set -euo pipefail
cd "$(dirname "$0")/.."
sender=; [ "${1:-}" = --sender ] && { sender=1; shift; }
target=${1:?usage: deploy.sh [--sender] user@host}
read -ra opts <<< "${SSH_OPTS:-}"
stage=$(mktemp -d); trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage/opt" "$stage/etc" "$stage/units"

if [ -n "$sender" ]; then
  cp collector/tailscale_sender.py "$stage/opt/"
  cp pribadi/sender.json "$stage/etc/"
  cp deploy/tailscale-sender.{service,timer} "$stage/units/"
else
  mkdir "$stage/opt/collector"
  cp collector/collector.py "$stage/opt/collector/"
  cp deploy/{compose.yaml,Caddyfile} "$stage/opt/"
  cp -r web "$stage/opt/web"
  rm -rf "$stage"/opt/web/{contoh,data.json,riwayat.json}
  [ -d pribadi/perangkat ] && cp pribadi/perangkat/* "$stage/opt/web/aset/perangkat/"
  version=v-$(cd "$stage/opt/web" && find . -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum | cut -c1-10)
  sed -i -E "s#(href|src)=\"(js/|css/|aset/font/)#\1=\"$version/\2#" "$stage/opt/web/index.html"
  cp pribadi/{collector.toml,links.caddy} "$stage/etc/"
  cp deploy/homelab-dashboard.service "$stage/units/"
fi
chmod -R u=rwX,go=rX "$stage"

tar -C "$stage" -czf - . | ssh "${opts[@]}" "$target" "sudo -n SENDER=$sender bash -c '$(cat <<'REMOTE'
set -euo pipefail
new=$(mktemp -d); trap "rm -rf $new" EXIT
tar -xzf - -C "$new" --no-same-owner
old=(); for p in opt/homelab-dashboard etc/homelab-dashboard; do [ -e "/$p" ] && old+=("$p"); done
if [ ${#old[@]} -gt 0 ]; then
  umask 077; tar -C / -czf "/var/backups/homelab-dashboard-$(date +%Y%m%d%H%M%S).tar.gz" "${old[@]}"; umask 022
fi
mkdir -p /opt/homelab-dashboard /etc/homelab-dashboard
cp -rT "$new/opt" /opt/homelab-dashboard
cp -rT "$new/etc" /etc/homelab-dashboard
cp "$new"/units/* /etc/systemd/system/
if [ -n "$SENDER" ]; then
  chmod 0644 /etc/homelab-dashboard/sender.json
  systemctl daemon-reload
  systemctl enable --now tailscale-sender.timer
  systemctl start tailscale-sender.service
else
  id homelab-dashboard >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin homelab-dashboard
  chown root:homelab-dashboard /etc/homelab-dashboard/collector.toml
  chmod 0640 /etc/homelab-dashboard/collector.toml
  systemctl daemon-reload
  systemctl enable homelab-dashboard.service
  systemctl restart homelab-dashboard.service
  cd /opt/homelab-dashboard
  docker compose up -d --force-recreate
fi
REMOTE
)'"
echo "installed on $target"
