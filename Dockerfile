# syntax=docker/dockerfile:1.7
# Multi-stage self-hosted build for ogun (100% client-side offline PWA + Rust WASM)

ARG BUILDPLATFORM=linux/amd64
FROM --platform=$BUILDPLATFORM rust:1-bookworm AS wasm-builder
WORKDIR /src

RUN apt-get update && apt-get install -y --no-install-recommends \
      curl \
      ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && curl -fsSL "https://github.com/WebAssembly/binaryen/releases/download/version_123/binaryen-version_123-$(uname -m)-linux.tar.gz" \
      | tar -xz -C /usr/local --strip-components=1 \
    && rustup target add wasm32-unknown-unknown \
    && (curl -fsSL https://rustwasm.github.io/wasm-pack/installer/init.sh | sh || cargo install --locked wasm-pack) \
    && (curl -fsSL https://just.systems/install.sh | bash -s -- --to /usr/local/bin || cargo install --locked just)

COPY Cargo.toml Cargo.lock justfile ./
COPY crates ./crates

RUN mkdir -p apps/web/public/wasm && just build-wasm-all

FROM --platform=$BUILDPLATFORM node:22-bookworm-slim AS web-builder
WORKDIR /src

ARG OGUN_OFFLINE_ASSETS=true
ARG VITE_BASE_PATH=/

RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json ./apps/web/package.json

RUN pnpm install --frozen-lockfile

COPY apps/web ./apps/web
COPY --from=wasm-builder /src/apps/web/public/wasm ./apps/web/public/wasm

ENV VITE_BASE_PATH=${VITE_BASE_PATH}
RUN if [ "$OGUN_OFFLINE_ASSETS" = "true" ]; then \
      pnpm --filter @ogun/web build:offline; \
    else \
      pnpm --filter @ogun/web build; \
    fi

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime
LABEL org.opencontainers.image.title="ogun" \
      org.opencontainers.image.description="Open-source, 100% local, offline-first utility suite (self-hosted PWA)" \
      org.opencontainers.image.source="https://github.com/facundoq/ogun" \
      org.opencontainers.image.licenses="GPL-3.0-or-later"

RUN rm -f /etc/nginx/conf.d/default.conf
COPY packaging/docker/nginx.conf /etc/nginx/conf.d/ogun.conf
COPY --from=web-builder /src/apps/web/dist /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz >/dev/null 2>&1 || exit 1
