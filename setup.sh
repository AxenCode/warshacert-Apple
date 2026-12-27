#!/usr/bin/env bash
# التشغيل على Ubuntu 24.04:  sudo bash setup.sh sign.example.com
set -euo pipefail
DOMAIN="${1:?اكتب الدومين}"
SRC="$(cd "$(dirname "$0")" && pwd)"

apt-get update
apt-get install -y git g++ make pkg-config libssl-dev nodejs python3 caddy ufw

rm -rf /opt/zsign-src
git clone --depth 1 https://github.com/zhlynn/zsign.git /opt/zsign-src
make -C /opt/zsign-src/build/linux clean
make -C /opt/zsign-src/build/linux
install -m 755 "$(find /opt/zsign-src -type f -name zsign -perm -u+x | head -n1)" /usr/local/bin/zsign

mkdir -p /opt/warshasign/apps
cp "$SRC/server.mjs" "$SRC/page.html" /opt/warshasign/
umask 077
printf 'PUBLIC_URL=https://%s\n' "$DOMAIN" > /etc/warshasign.env
umask 022

cat > /etc/systemd/system/warshasign.service <<EOF
[Unit]
Description=WarshaCert signing service
After=network.target
[Service]
EnvironmentFile=/etc/warshasign.env
ExecStart=/usr/bin/node /opt/warshasign/server.mjs
Restart=always
DynamicUser=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes
NoNewPrivileges=yes
ProtectProc=invisible
MemoryMax=1500M
[Install]
WantedBy=multi-user.target
EOF

printf '%s {\n  reverse_proxy 127.0.0.1:3000\n}\n' "$DOMAIN" > /etc/caddy/Caddyfile
ufw allow OpenSSH; ufw allow 80; ufw allow 443; ufw --force enable
systemctl daemon-reload
systemctl enable --now warshasign
systemctl restart warshasign caddy
echo "جاهز: https://$DOMAIN"
