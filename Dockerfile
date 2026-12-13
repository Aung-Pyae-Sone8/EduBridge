FROM node:22.22.3-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS setup
COPY infrastructure/docker/setup.sh /setup.sh
CMD ["sh", "/setup.sh"]

FROM base AS workspace
RUN npm install -g pnpm@10.33.0
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/
RUN pnpm install --frozen-lockfile
RUN pnpm build:shared

FROM workspace AS api
COPY apps/api ./apps/api
RUN pnpm --filter @edubridge/api build
COPY infrastructure/docker/api-start.sh infrastructure/docker/admin.sh /
ENV NODE_ENV=production
WORKDIR /app/apps/api
USER node
CMD ["sh", "/api-start.sh"]

FROM workspace AS web
COPY apps/web ./apps/web
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @edubridge/web build && chown -R node:node apps/web/.next
ENV NODE_ENV=production
WORKDIR /app/apps/web
USER node
CMD ["node", "node_modules/next/dist/bin/next", "start", "-H", "0.0.0.0"]

FROM python:3.12-slim AS recommendations
WORKDIR /app
COPY apps/recommendation-service/ ./
RUN pip install --no-cache-dir .
ENV RECOMMENDATION_HOST=0.0.0.0
USER nobody
CMD ["edubridge-recommendations"]
