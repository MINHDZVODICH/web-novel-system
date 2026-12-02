# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS deps
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

FROM deps AS build
ARG API_INTERNAL_BASE_URL=http://backend:4000
ARG NEXT_PUBLIC_OPENCODE_URL=http://127.0.0.1:4096
ENV API_INTERNAL_BASE_URL=${API_INTERNAL_BASE_URL} \
    NEXT_PUBLIC_OPENCODE_URL=${NEXT_PUBLIC_OPENCODE_URL} \
    NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY storage/public/assets ./storage/public/assets
COPY frontend ./frontend
WORKDIR /app/frontend
RUN npm run build

FROM build AS test
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN npx playwright install --with-deps chromium && \
    printf '#!/bin/sh\nset -e\nexport PLAYWRIGHT_CHROMIUM_EXECUTABLE="$(node -e "console.log(require(\x27playwright\x27).chromium.executablePath())")"\nexec "$@"\n' > /usr/local/bin/playwright-entrypoint.sh && \
    chmod +x /usr/local/bin/playwright-entrypoint.sh
WORKDIR /app/frontend
ENTRYPOINT ["/usr/local/bin/playwright-entrypoint.sh"]

FROM node:22-alpine AS prod-deps
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --omit=dev && \
    npm install --no-save typescript@^5.9.3 && \
    npm cache clean --force

FROM node:22-alpine AS runner
WORKDIR /app/frontend
ENV NODE_ENV=production \
    HOSTNAME=0.0.0.0 \
    PORT=3001 \
    NEXT_TELEMETRY_DISABLED=1

COPY --chown=node:node frontend/package.json frontend/package-lock.json frontend/next.config.ts ./
COPY --chown=node:node --from=prod-deps /app/frontend/node_modules ./node_modules
COPY --chown=node:node --from=build /app/frontend/.next ./.next
COPY --chown=node:node storage/public/assets /app/storage-seed/public/assets
COPY frontend/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

RUN mkdir -p /app/storage-seed/uploads && \
    chown node:node /app /app/storage-seed /app/storage-seed/public /app/storage-seed/uploads && \
    sed -i 's/\r$//' /usr/local/bin/docker-entrypoint.sh && \
    chmod +x /usr/local/bin/docker-entrypoint.sh

USER node
EXPOSE 3001

HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3001) + '/').then(r => process.exit(r.status < 500 ? 0 : 1)).catch(() => process.exit(1))"

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0", "--port", "3001"]
