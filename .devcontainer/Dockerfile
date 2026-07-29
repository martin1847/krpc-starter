# krpc-starter dev container: JDK 21 (backend) + Node 20/pnpm (frontend) +
# iptables/ipset for the egress firewall (init-firewall.sh, applied post-create).
FROM mcr.microsoft.com/devcontainers/java:21-bookworm

# Node 20 via nvm feature is heavier; install from NodeSource, pnpm via corepack.
RUN curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
  && apt-get install -y --no-install-recommends nodejs iptables ipset dnsutils \
  && rm -rf /var/lib/apt/lists/* \
  && corepack enable
