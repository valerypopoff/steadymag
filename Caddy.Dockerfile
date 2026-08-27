FROM caddy:2.10-alpine

# Bake proxy rules into the release artifact. A bind mount would leave an
# already-running Caddy process on stale routes after a Caddyfile-only deploy.
COPY Caddyfile /etc/caddy/Caddyfile
