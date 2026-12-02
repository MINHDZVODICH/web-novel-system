# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS deps
ENV PUPPETEER_SKIP_DOWNLOAD=true
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci

FROM deps AS build
WORKDIR /app/backend
COPY backend/ ./
RUN DATABASE_URL="postgresql://build:build@127.0.0.1:5432/build" npx prisma generate && \
    npm run build

FROM build AS test
WORKDIR /app
COPY docs/openapi.yaml ./docs/openapi.yaml
COPY storage/public/assets ./storage/public/assets
RUN mkdir -p ./storage/uploads
WORKDIR /app/backend

FROM node:22-bookworm-slim AS prod-deps
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json backend/prisma.config.ts ./
COPY backend/prisma/schema.prisma ./prisma/schema.prisma
RUN npm ci --omit=dev && \
    npm install --no-save tsx@^4.20.0 prisma@7.10.1 && \
    DATABASE_URL="postgresql://build:build@127.0.0.1:5432/build" npx prisma generate && \
    npm cache clean --force

FROM node:22-bookworm-slim AS runner
WORKDIR /app/backend
ENV HOST=0.0.0.0 \
    PORT=4000

COPY --chown=node:node backend/package.json backend/package-lock.json backend/tsconfig.json backend/prisma.config.ts ./
COPY --chown=node:node --from=prod-deps /app/backend/node_modules ./node_modules
COPY --chown=node:node --from=build /app/backend/dist ./dist
COPY --chown=node:node backend/prisma ./prisma
COPY --chown=node:node backend/content ./content
COPY --chown=node:node backend/scripts ./scripts
COPY --chown=node:node backend/src ./src
COPY --chown=node:node docs/openapi.yaml /app/docs/openapi.yaml
COPY backend/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

RUN mkdir -p /app/storage-seed/public/assets /app/storage-seed/uploads && \
    chown node:node /app /app/storage-seed /app/storage-seed/public /app/storage-seed/public/assets /app/storage-seed/uploads && \
    sed -i 's/\r$//' /usr/local/bin/docker-entrypoint.sh && \
    chmod +x /usr/local/bin/docker-entrypoint.sh

USER node
EXPOSE 4000

HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4000) + '/health/live').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["npm", "start"]
