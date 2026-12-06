#!/bin/bash
# Restarts envio-indexer when the process is alive but Base stops advancing
# (Nov 2026 outage). Base always produces blocks, so 2 checks 5 min apart
# with no progress means it is stuck. Unreadable state is left to systemd.
STATE=/var/lib/envio-watchdog/state
mkdir -p "$(dirname "$STATE")"
cur=$(curl -s -m10 -X POST http://127.0.0.1:8080/v1/graphql -H "content-type: application/json" \
  -d "{\"query\":\"{chain_metadata(where:{chain_id:{_eq:8453}}){latest_processed_block}}\"}" \
  | python3 -c "import sys,json;print(json.load(sys.stdin)[\"data\"][\"chain_metadata\"][0][\"latest_processed_block\"])" 2>/dev/null)
if [ -z "$cur" ]; then echo "cannot read indexer state, skipping"; exit 0; fi
read -r prev strikes < "$STATE" 2>/dev/null || { prev=0; strikes=0; }
if [ "$cur" = "$prev" ]; then strikes=$((strikes + 1)); else strikes=0; fi
if [ "$strikes" -ge 2 ]; then
  echo "Base stuck at block $cur for 10 min, restarting envio-indexer"
  systemctl restart envio-indexer
  strikes=0
fi
echo "$cur $strikes" > "$STATE"
