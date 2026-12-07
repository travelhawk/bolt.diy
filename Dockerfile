# ---- build stage ----
FROM node:22.23.5-bookworm-slim AS build
WORKDIR /app

# CI-friendly env
ENV HUSKY=0
ENV CI=true

# Use pnpm
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate

# Ensure git is available for build and runtime scripts
RUN apt-get update && apt-get install -y --no-install-recommends git \
  && rm -rf /var/lib/apt/lists/*

# Accept (optional) build-time public URL for Remix/Vite (Coolify can pass it)
ARG VITE_PUBLIC_APP_URL
ENV VITE_PUBLIC_APP_URL=${VITE_PUBLIC_APP_URL}

# Allow overriding the Node.js heap size for the build step on memory-limited hosts
ARG NODE_BUILD_MEMORY=4096

# Install deps efficiently
COPY package.json pnpm-lock.yaml* pnpm-workspace.yaml ./
RUN pnpm fetch

# Copy source and build
COPY . .
# install with dev deps (needed to build)
RUN pnpm install --offline --frozen-lockfile

# Build the app for the self-hosted Node.js runtime (SSR + client, no Cloudflare)
RUN NODE_OPTIONS=--max-old-space-size=${NODE_BUILD_MEMORY} pnpm run build:node

# ---- production dependencies (no dev deps, no install scripts) ----
FROM build AS prod-deps
WORKDIR /deps
RUN cp /app/package.json /app/pnpm-lock.yaml /app/pnpm-workspace.yaml ./ \
  && pnpm install --prod --offline --frozen-lockfile --ignore-scripts

# ---- production stage ----
# Runs the self-hosted Node.js server (scripts/serve.mjs) directly: no pnpm as
# PID 1, no Cloudflare Pages, Workers or Wrangler. serve.mjs handles SIGTERM and
# SIGINT itself (graceful shutdown, closes the database).
FROM node:22.23.5-bookworm-slim AS bolt-ai-production
WORKDIR /app

# Non-sensitive build arguments
ARG VITE_LOG_LEVEL=info
ARG DEFAULT_NUM_CTX

ENV NODE_ENV=production \
    PORT=5173 \
    HOST=0.0.0.0 \
    DATA_DIR=/app/data \
    NODE_OPTIONS=--disable-warning=ExperimentalWarning \
    VITE_LOG_LEVEL=${VITE_LOG_LEVEL} \
    DEFAULT_NUM_CTX=${DEFAULT_NUM_CTX} \
    RUNNING_IN_DOCKER=true

# Secrets (API keys, ADMIN_PASSWORD, ...) are provided at runtime via
# docker compose / .env, never baked into the image.

# curl for the healthcheck; CA bundle for outbound HTTPS
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
  && update-ca-certificates \
  && test -s /etc/ssl/certs/ca-certificates.crt \
  && rm -rf /var/lib/apt/lists/*

COPY --from=prod-deps /deps/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/LICENSE ./LICENSE
COPY --from=build /app/build ./build
COPY --from=build /app/scripts/serve.mjs /app/scripts/serve-utils.mjs ./scripts/

# Data directory (SQLite database + secret.key). The app runs as the
# unprivileged "node" user; a fresh named volume inherits this ownership.
RUN mkdir -p /app/data && chown node:node /app/data && chmod 700 /app/data

USER node

EXPOSE 5173

# Healthy only when the server answers and the database is reachable
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD curl -fsS http://127.0.0.1:5173/api/health || exit 1

CMD ["node", "scripts/serve.mjs"]


# ---- development stage ----
FROM build AS development

# Non-sensitive development arguments
ARG VITE_LOG_LEVEL=debug
ARG DEFAULT_NUM_CTX

# Set non-sensitive environment variables for development
ENV VITE_LOG_LEVEL=${VITE_LOG_LEVEL} \
    DEFAULT_NUM_CTX=${DEFAULT_NUM_CTX} \
    RUNNING_IN_DOCKER=true

# Note: API keys should be provided at runtime via docker run -e or docker-compose
# Example: docker run -e OPENAI_API_KEY=your_key_here ...

RUN mkdir -p /app/run
CMD ["pnpm", "run", "dev", "--host"]
