#!/usr/bin/env bash
# Install alongside an existing user service that runs node server/index.ts.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
unit=sofatv.service
units="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
home="$HOME/.local/share/sofatv"
pid=$(systemctl --user show "$unit" -p MainPID --value)
[[ "$pid" -gt 0 ]] || { echo "Start $unit first" >&2; exit 1; }
node=$(readlink -f "/proc/$pid/exe")
root=$(readlink -f "/proc/$pid/cwd")
bin=$(dirname "$node")
[[ -f "$root/server/index.ts" && -x "$bin/npm" && -d "$root/media" ]]
[[ "$("$node" -p 'Number(process.versions.node.split(".")[0])>=24')" == true ]]
grep -zxq 'server/index.ts' "/proc/$pid/cmdline"
for tool in ss tar flock; do command -v "$tool" >/dev/null; done
media=$(realpath "$root/media")
for path in "$home" "$bin" "$media"; do [[ "$path" =~ ^/[a-zA-Z0-9._/-]+$ ]]; done
drop="$units/$unit.d/delivery.conf"
for path in "$home" "$drop" "$units/sofatv-update.service" "$units/sofatv-update.timer"; do
  if [[ -e "$path" || -L "$path" ]]; then echo "Already exists: $path" >&2; exit 1; fi
done
mkdir -p "$units/$unit.d" "$home/releases"
ln -s "$root" "$home/current"
install -m 600 update.mjs "$home/update.mjs"
cat > "$drop" <<EOF
[Service]
WorkingDirectory=$home/current
Environment=SOFATV_HOME=$home
Environment=SOFATV_MEDIA=$media
EOF
cat > "$units/sofatv-update.service" <<EOF
[Unit]
Description=SofaTV release check
[Service]
Type=oneshot
UMask=0077
NoNewPrivileges=yes
TimeoutStartSec=10min
Environment=SOFATV_HOME=$home
Environment=SOFATV_MEDIA=$media
Environment=PATH=$bin:/usr/local/bin:/usr/bin:/bin
ExecStart=/usr/bin/flock -n $home/update.lock $node $home/update.mjs
EOF
cat > "$units/sofatv-update.timer" <<EOF
[Unit]
Description=Check SofaTV releases every five minutes
[Timer]
OnStartupSec=1min
OnUnitInactiveSec=5min
AccuracySec=10s
[Install]
WantedBy=timers.target
EOF
systemctl --user daemon-reload
systemctl --user enable --now sofatv-update.timer
systemctl --user start sofatv-update.service
systemctl --user list-timers sofatv-update.timer
