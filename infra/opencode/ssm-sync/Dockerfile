FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

RUN addgroup -g 10001 opencode && \
    adduser -u 10001 -G opencode -D opencode

COPY --chown=10001:10001 sync-token.mjs ./

USER 10001:10001

CMD ["node", "sync-token.mjs"]
