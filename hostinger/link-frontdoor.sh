#!/bin/sh
# One-time helper: adds the Dadri block to the shared front door (StockFlow's Caddy) and reloads it.
# Keeps a backup, validates before reloading, and restores the backup if the new config is invalid.
set -u
F=/pgim/Caddyfile
[ -f "$F" ] || { echo "ERROR: $F not found"; exit 1; }
if grep -q 'srv2313559.hstgr.cloud' "$F"; then
  echo "Dadri block already present"
else
  cp "$F" /pgim/Caddyfile.bak-before-dadri && echo "backup saved: Caddyfile.bak-before-dadri"
  printf '\n' >> "$F"
  echo "$BLOCK_B64" | base64 -d >> "$F"
  echo "Dadri block appended"
fi
if docker exec pgim-caddy-1 caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile; then
  docker exec pgim-caddy-1 caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile && echo "RELOADED OK"
else
  echo "INVALID CONFIG - restoring backup"
  [ -f /pgim/Caddyfile.bak-before-dadri ] && cat /pgim/Caddyfile.bak-before-dadri > "$F" && echo "restored"
fi
echo "--- current front door sites:"; grep -E '^[^[:space:]#].*\{' "$F"
