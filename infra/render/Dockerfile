# The whole demonstration in one container, for a host that runs one container: docs/12-render.md
FROM node:24-alpine AS site
WORKDIR /site/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY infra/web/Caddyfile /site/infra/web/Caddyfile
COPY frontend/index.html frontend/tsconfig.json frontend/vite.config.ts ./
COPY frontend/public ./public
COPY frontend/src ./src
RUN npx vite build

FROM caddy:2-alpine AS caddy
# A plain copy leaves behind the right to open ports below 1024, which some hosts refuse to run.
RUN cp /usr/bin/caddy /caddy

FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /srv
COPY backend/requirements.lock ./
RUN pip install --no-deps -r requirements.lock
COPY --from=caddy /caddy /usr/bin/caddy
COPY infra/web/Caddyfile /etc/caddy/Caddyfile
COPY backend/alembic.ini ./
COPY backend/migrations ./migrations
COPY backend/app ./app
COPY infra/render/start.py ./start.py
# Never inside /srv: the web server hands out everything in its folder.
COPY --from=site /site/frontend/dist /site
RUN python -m compileall -q app && useradd --system --uid 10001 --no-create-home corbel && mkdir /data && chown corbel /data
USER corbel
CMD ["python", "start.py"]
