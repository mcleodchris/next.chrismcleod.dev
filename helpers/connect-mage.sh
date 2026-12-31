#!/usr/bin/env bash
# Only on disposable Actions runners. Keep Mage's HTTPS name and certificate
# while resolving its public CNAME and private MagicDNS target separately.
set -euo pipefail
if [[ "${RUNNER_ENVIRONMENT:-}" != github-hosted ]]; then
  echo "Mage host setup requires a disposable GitHub-hosted runner." >&2
  exit 1
fi
host=mage.chrismcleod.dev

resolved=false
for delay in 0 2 5 10; do
  sleep "$delay"
  if peer=$(dig @100.100.100.100 +short +tries=1 +time=3 "$host" CNAME) &&
     [[ "$peer" =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]*\.ts\.net\.$ ]] &&
     ip=$(tailscale ip -4 "${peer%.}" 2>/dev/null) &&
     [[ "$ip" =~ ^100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.[0-9]+\.[0-9]+$ ]]; then
    printf '%s %s\n' "$ip" "$host" | sudo tee -a /etc/hosts >/dev/null
    echo "Resolved Mage via its Tailscale peer."
    resolved=true
    break
  fi
done
if [[ "$resolved" == false ]]; then
  echo "::warning::Could not resolve Mage's Tailscale peer. Trying system DNS."
fi

# Check the same HTTPS path to Mage that both Node and curl will use, without
# sending a token, triggering a webhook or following a redirect.
status=$(curl --silent --show-error --fail --output /dev/null --write-out '%{http_code}' \
  --connect-timeout 5 --max-time 10 --retry 3 --retry-all-errors --retry-max-time 45 \
  "https://$host/openapi.json")
if [[ "$status" != 200 ]]; then
  echo "Unexpected Mage probe response (HTTP $status)." >&2
  exit 1
fi
