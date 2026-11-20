# syntax=docker/dockerfile:1
# Build context: the repository root (npm workspaces). Used by docker-compose.yml.
# --ignore-scripts: the root "prepare" script needs git, and no API dependency needs an install script.

FROM node:22-alpine AS manifests
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/

FROM manifests AS build
RUN npm ci --ignore-scripts -w @d4d/api
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run typecheck -w @d4d/shared && npm run build -w @d4d/api

# One-shot runner for the "migrate" Compose service. drizzle-kit is a dev dependency, so this reuses the build stage
# (dev dependencies, apps/api/drizzle, drizzle.config.ts) instead of the slim runtime image.
FROM build AS migrate
WORKDIR /app/apps/api
USER node
CMD ["npx", "drizzle-kit", "migrate"]

FROM manifests AS prod-deps
RUN npm ci --ignore-scripts --omit=dev -w @d4d/api && npm cache clean --force

FROM node:22-alpine AS runtime
ENV NODE_ENV=production PORT=4000
WORKDIR /app
COPY --from=prod-deps /app/node_modules node_modules
COPY --from=build /app/packages/shared packages/shared
COPY --from=build /app/apps/api/package.json apps/api/package.json
COPY --from=build /app/apps/api/dist apps/api/dist
WORKDIR /app/apps/api
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/server.js"]
