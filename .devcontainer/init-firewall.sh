#!/usr/bin/env bash
# Default-deny egress firewall for agent sessions inside the dev container.
# Purpose: reduce the blast radius of a compromised dependency or a
# prompt-injected agent (exfiltration, C2). This is risk REDUCTION, not a
# security boundary — a container does not stop exfiltration of anything the
# container can reach (see Anthropic devcontainer docs for the same caveat).
#
# Allowlist: package registries + GitHub + Anthropic API. Domains resolve at
# init time into an ipset; re-run the script to refresh IPs.
# Requires NET_ADMIN + NET_RAW (granted in devcontainer.json runArgs).
set -euo pipefail

ALLOWED_DOMAINS=(
  registry.npmjs.org
  repo.maven.apache.org
  plugins.gradle.org services.gradle.org
  github.com api.github.com codeload.github.com objects.githubusercontent.com
  raw.githubusercontent.com ghcr.io
  api.anthropic.com
  deb.nodesource.com
)

ipset destroy allowed-domains 2>/dev/null || true
ipset create allowed-domains hash:net

for domain in "${ALLOWED_DOMAINS[@]}"; do
  for ip in $(dig +short A "$domain" | grep -E '^[0-9.]+$'); do
    ipset add allowed-domains "$ip" 2>/dev/null || true
  done
done

iptables -F OUTPUT
# Loopback + established flows + DNS + local docker networks (backend compose DB).
iptables -A OUTPUT -o lo -j ACCEPT
iptables -A OUTPUT -m state --state ESTABLISHED,RELATED -j ACCEPT
iptables -A OUTPUT -p udp --dport 53 -j ACCEPT
iptables -A OUTPUT -p tcp --dport 53 -j ACCEPT
iptables -A OUTPUT -d 10.0.0.0/8 -j ACCEPT
iptables -A OUTPUT -d 172.16.0.0/12 -j ACCEPT
iptables -A OUTPUT -d 192.168.0.0/16 -j ACCEPT
iptables -A OUTPUT -m set --match-set allowed-domains dst -j ACCEPT
iptables -A OUTPUT -j REJECT --reject-with icmp-port-unreachable

echo "init-firewall: default-deny egress active (${#ALLOWED_DOMAINS[@]} domains allowlisted)."
# Negative probe (run manually): curl -m 5 https://example.com  -> must FAIL
# Positive control:              curl -m 5 https://api.github.com -> must succeed
