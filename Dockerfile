# SPDX-License-Identifier: LicenseRef-Hippocratic-3.0
#
# The website for a closed system: static files and nginx, no Cloudflare, no internet.
#   docker build -t jawafdehi-web-closed .
#   docker run -e API_ORIGIN=https://api.example.org -e AUTH_ORIGIN=https://sign-in.example.org ...
# The addresses are filled in when the container starts, so one image fits every server. The staff
# sign-in's client ids are not: they are this repo's defaults, fixed at build time.
# jawafdehi.org itself is NOT built from this; it runs on the Worker (wrangler.toml).
FROM --platform=$BUILDPLATFORM oven/bun:1.3-slim AS build
WORKDIR /src
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --ignore-scripts
COPY . .
RUN VITE_CLOSED_SITE=true VITE_NO_FILES=true VITE_JAWAFDEHI_API_BASE_URL=https://api-origin.invalid VITE_OIDC_AUTHORITY=https://auth-origin.invalid \
      bunx --bun vite build \
    && ! grep -rlE "ingest\.(de\.)?sentry\.io" dist/client

FROM nginxinc/nginx-unprivileged:1.29-alpine
COPY --from=build /src/dist/client /site
COPY closed/nginx.conf /site.conf
COPY --chmod=755 closed/addresses.sh /docker-entrypoint.d/40-addresses.sh
# The filled-in copy goes to /tmp, so the root filesystem can be read-only.
RUN rm /etc/nginx/conf.d/default.conf && ln -s /tmp/site.conf /etc/nginx/conf.d/default.conf
