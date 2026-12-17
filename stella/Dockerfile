# syntax=docker/dockerfile:1
# Stella - eigener Dienst. Build-Kontext ist das Repo-Wurzelverzeichnis:
#   docker build -f stella/Dockerfile .
# In Coolify: Base Directory "/", Dockerfile Location "/stella/Dockerfile", Port 3000.

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build:stella

FROM node:24-alpine AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    STATIC_DIR=dist \
    STELLA_MIGRATIONS_DIR=db/migrations
WORKDIR /app
# Das Server-Bundle enthaelt alle Abhaengigkeiten - kein node_modules noetig.
COPY --from=build /app/stella/dist-server ./
COPY --from=build /app/stella/dist ./dist
COPY stella/db/migrations ./db/migrations
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "index.mjs"]
