# One image for both processes:
#   API server (default):  node dist/server.js
#   Temporal worker:       node dist/temporal/worker.js
#
# Debian-based (not Alpine) because Temporal's native worker and its bundler need glibc.

# ---- build: install all deps and compile TypeScript ----
FROM node:24-bookworm-slim AS build
WORKDIR /app

COPY package*.json ./
RUN npm install

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ---- runtime: production deps + compiled JS only ----
FROM node:24-bookworm-slim
WORKDIR /app

# CA certificates for TLS connections (e.g. Temporal Cloud)
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates \
 && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production

COPY package*.json ./
RUN npm install --omit=dev && npm cache clean --force

COPY --from=build /app/dist ./dist

USER node
EXPOSE 5000

CMD ["node", "dist/server.js"]
