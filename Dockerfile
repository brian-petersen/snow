# syntax=docker/dockerfile:1

# ---------------------------------------------------------------- build
FROM node:26-alpine AS build
WORKDIR /app
RUN npm install -g pnpm@12.24.0

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY server/package.json server/package.json
COPY web/package.json web/package.json
RUN pnpm install --frozen-lockfile

COPY server server
COPY web web
RUN pnpm --filter ./web build && pnpm --filter ./server build

# ---------------------------------------------------------------- runtime
FROM node:26-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8787 \
    SNOW_DB=/app/data/snow.db

RUN npm install -g pnpm@12.24.0

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY server/package.json server/package.json
COPY web/package.json web/package.json
RUN pnpm install --frozen-lockfile --prod && pnpm store prune

COPY --from=build /app/server/dist server/dist
COPY --from=build /app/web/dist web/dist

RUN mkdir -p /app/data && chown -R node:node /app
USER node

EXPOSE 8787
VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=3s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8787/api/health || exit 1

CMD ["node", "server/dist/index.js"]
