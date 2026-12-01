# syntax=docker/dockerfile:1
# The app as a Docker image (T7.8). docker-compose.yml builds two targets from this file:
#   build  everything (all packages, prisma CLI, tsx): used once per deploy to run the
#          database migrations (`prisma migrate deploy`) and scripts/create-super-admin.ts
#   app    the small image that serves the site: Next.js standalone + Chromium for PDFs

FROM node:22-bookworm-slim AS base
# openssl: Prisma's query engine needs it; ca-certificates: https to SMS providers, gateways, S3
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# The type check inside `next build` needs more than Node's default ~2 GB heap now (Prisma's
# types grow with every model). The server needs about 4 GB of RAM (or swap) for the build.
ENV NODE_OPTIONS=--max-old-space-size=4096
# The build needs these names to exist, not the server's real values (those come from .env
# at run time and never go into the image).
RUN npx prisma generate \
  && DATABASE_URL="mysql://build:build@localhost:3306/build" \
     AUTH_SECRET="build-time-only-not-a-real-secret-0123456789" \
     SECRET_BOX_KEY="AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=" \
     ROOT_DOMAIN="localhost" \
     npm run build

FROM base AS app
# Chromium makes the PDFs (ID cards, marksheets, receipts); the Bangla PDF font ships with the
# app (src/server/pdf/fonts), fonts-noto-core covers anything else.
RUN apt-get update && apt-get install -y --no-install-recommends chromium fonts-noto-core tini \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    CHROME_PATH=/usr/bin/chromium \
    CHROME_NO_SANDBOX=1 \
    STORAGE_DIR=/app/storage
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
# uploads (STORAGE_DRIVER=local) live on a volume mounted here; owned by the app's user
RUN mkdir -p /app/storage && chown node:node /app/storage
USER node
EXPOSE 3000
# tini passes Docker's stop signal on and reaps Chromium's child processes
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "server.js"]
