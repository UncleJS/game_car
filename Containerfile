# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 UncleJS

# ---- build stage: install production dependencies (compiles better-sqlite3 if no prebuild) ----
FROM docker.io/library/node:26-trixie-slim AS build
LABEL app=game-car

RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# ---- runtime stage ----
FROM docker.io/library/node:26-trixie-slim

WORKDIR /app

COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node server ./server
COPY --chown=node:node public ./public

RUN mkdir -p /app/data && chown node:node /app/data

ENV NODE_ENV=production
ENV PORT=8080
ENV DATA_DIR=/app/data
ENV DB_PATH=/app/data/scores.db

USER node
EXPOSE 8080

CMD ["node", "server/index.js"]
