# Caddy with a DNS provider module for the DNS-01 challenge (local backup).
# DNS_MODULE: any module from https://github.com/caddy-dns (e.g. hetzner, desec, inwx).
FROM caddy:2.10.2-builder AS builder
ARG DNS_MODULE=github.com/caddy-dns/hetzner
RUN xcaddy build --with ${DNS_MODULE}

FROM caddy:2.10.2-alpine
COPY --from=builder /usr/bin/caddy /usr/bin/caddy
