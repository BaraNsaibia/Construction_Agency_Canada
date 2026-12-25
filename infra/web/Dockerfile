FROM node:24-alpine AS build
WORKDIR /site/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY infra/web/Caddyfile /site/infra/web/Caddyfile
COPY frontend/index.html frontend/tsconfig.json frontend/vite.config.ts ./
COPY frontend/public ./public
COPY frontend/src ./src
RUN npx vite build

FROM caddy:2-alpine
COPY infra/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /site/frontend/dist /srv
