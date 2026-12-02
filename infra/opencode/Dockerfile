FROM ghcr.io/anomalyco/opencode:2.2.6@sha256:d33584b4fc7b29c2f604d297b18f9919da0961e47bac1a6948b12d0841e13837

RUN addgroup -g 10001 opencode && \
    adduser -u 10001 -G opencode -h /home/opencode -D opencode && \
    mkdir -p /home/opencode/.config/opencode /workspace && \
    chown -R 10001:10001 /home/opencode /workspace

COPY --chown=10001:10001 opencode.jsonc /home/opencode/.config/opencode/opencode.json
COPY docker-entrypoint-cloud.sh /usr/local/bin/docker-entrypoint-cloud.sh
COPY oauth-relay-proxy.mjs /usr/local/bin/oauth-relay-proxy.mjs
RUN sed -i 's/\r$//' /usr/local/bin/docker-entrypoint-cloud.sh /usr/local/bin/oauth-relay-proxy.mjs && \
    chmod 755 /usr/local/bin/docker-entrypoint-cloud.sh /usr/local/bin/oauth-relay-proxy.mjs

USER 10001:10001
WORKDIR /workspace
ENV HOME=/home/opencode
