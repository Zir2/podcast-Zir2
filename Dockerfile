# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Build-Stage: Frontend (Vite) und Server (esbuild) bauen
# ---------------------------------------------------------------------------
FROM node:24-alpine AS build

WORKDIR /app

# Erst nur die Manifeste kopieren, damit der npm-ci-Layer im Cache bleibt,
# solange sich die Dependencies nicht aendern.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Typecheck (Frontend + Server), Vite-Bundle nach dist/, Server-Bundle nach
# dist-server/. Keine Build-Variablen mehr noetig: Das Frontend spricht nur
# noch mit /api auf derselben Domain.
RUN npm run build

# ---------------------------------------------------------------------------
# Runtime-Stage: Node liefert Seite und API aus
# ---------------------------------------------------------------------------
FROM node:24-alpine AS runtime

ENV NODE_ENV=production \
    PORT=3000

WORKDIR /app

# Das Server-Bundle enthaelt alle Abhaengigkeiten - kein node_modules noetig.
COPY --from=build /app/dist-server ./
COPY --from=build /app/dist ./dist
COPY db/migrations ./db/migrations
# Einmalige Importe (Redaktionsplan, fehlende Transkripte): node cli.mjs seed db/seed/<datei>
COPY db/seed ./db/seed

# Ablage fuer Studio-Dateien (unterschriebene Einwilligungen von Gaesten).
# In Coolify als Persistent Storage einhaengen, sonst sind die Dateien nach
# dem naechsten Deploy weg (siehe deploy/README.md).
ENV STUDIO_FILES_DIR=/app/data/studio-files
RUN mkdir -p /app/data/studio-files && chown -R node:node /app/data

USER node

# Port 3000, weil Coolify das als Default fuer "Ports Exposes" annimmt.
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s --start-period=60s --retries=3 \
    CMD wget -qO- http://127.0.0.1:3000/healthz >/dev/null 2>&1 || exit 1

# Spielt beim Start fehlende Migrationen ein und startet dann den Server.
CMD ["node", "index.mjs"]
