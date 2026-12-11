# Same shape as Feedhouse's and dt-next's Dockerfiles.

# ── Dashboard ────────────────────────────────────────────────────────────
# Vite 8 needs Node 20.19+ or 22+. Built on the builder's own platform: the
# output is static files, the same for every architecture the image targets.
FROM --platform=$BUILDPLATFORM node:26-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# ── Runtime ──────────────────────────────────────────────────────────────
# The bare BoxLang CLI: BoxExpress runs its own HTTP server, and serves the
# API and the dashboard on one port. Pinned so a rebuild never changes
# BoxLang underneath; bump it deliberately.
FROM ortussolutions/boxlang:cli-1.20.0 AS app

ENV APP_DIR=/app
WORKDIR $APP_DIR

# install-bx-module finds its helper scripts through this. ARG, not ENV: any
# BOXLANG_* variable present at runtime makes BoxLang drop config file blocks.
ARG BOXLANG_INSTALL_HOME=/usr/local/boxlang

# The base image ships a sample site in /app.
RUN rm -rf /app/* /app/.[!.]*

# Each at a version, so a rebuild never changes one underneath: without one,
# install-bx-module takes whatever ForgeBox has that day. Both database
# drivers are installed; MONITOR_DB_DRIVER picks one at start.
ARG BOXLANG_MODULES=boxlang-express@0.2.33,bx-sqlite@1.3.0+6,bx-mysql@1.2.0+8,bx-password-encrypt@1.0.2+8,bx-ai@3.3.2+17
RUN install-bx-module "$BOXLANG_MODULES" --local

# bx-monitor is a private package on ForgeBox from 0.4.0, which install-bx-module
# can't fetch, so it comes from its public repository: the commit v0.6.0 names,
# less what the package leaves out.
ARG BX_MONITOR_COMMIT=15b8d72eacc30163f22496bfd29af9a35b85dfbf
RUN mkdir boxlang_modules/bx-monitor \
	&& curl -fsSL "https://github.com/robertz/bx-monitor/archive/${BX_MONITOR_COMMIT}.tar.gz" \
		| tar -xz --strip-components=1 -C boxlang_modules/bx-monitor \
	&& cd boxlang_modules/bx-monitor \
	&& rm -rf tests scripts run-tests.bxs setup-tests.bxs .editorconfig .gitignore \
	&& grep -q '"version":"0.6.0"' box.json

COPY server/server.bxs server/start.sh server/.boxlang.json ./
COPY server/services/ services/
COPY server/routes/ routes/
COPY server/migrations/ migrations/
COPY server/scripts/ scripts/
COPY --from=web /web/dist web/

# An ordinary user, not root. BoxLang keeps its home (compiled classes, caches,
# logs) in ~/.boxlang, so the image's copy moves with it. /data is made here,
# owned by that user, so a named volume mounted on it starts out writable.
RUN useradd --system --create-home --home-dir /home/app --shell /usr/sbin/nologin app \
	&& cp -a /root/.boxlang /home/app/.boxlang \
	&& mkdir /data \
	&& chown -R app:app /home/app /app /data
USER app
# the base image sets HOME=/root, where the launcher keeps its startup cache
ENV HOME=/home/app

ENV WEB_ROOT=/app/web
ENV PORT=8080
# SQLite's file, on the volume
ENV MONITOR_DB_PATH=/data/monitor.db
VOLUME /data
EXPOSE 8080

# The heap is a share of whatever memory the container is given. Running out
# of heap exits, so Docker restarts the container.
# Under 2 GB the JVM would pick the serial collector, whose pauses are whole
# requests long; G1 is named so a small container gets it too.
ENV JAVA_OPTS="-XX:MaxRAMPercentage=65 -XX:+UseG1GC -XX:+ExitOnOutOfMemoryError"
# The boxlang launcher adds -XX:TieredStopAtLevel=1 for scripts; a long-running
# server wants full C2 compilation, and the last flag wins.
ENV BOXLANG_OPTS="-XX:TieredStopAtLevel=4"

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
	CMD curl -fsS "http://localhost:${PORT}/health" || exit 1

# start.sh points the bx-monitor module at this collector, then runs boxlang server.bxs
CMD ["./start.sh"]

# ── Tests ────────────────────────────────────────────────────────────────
# The specs, run in the image above: the same BoxLang and modules as the
# collector that ships.
#   docker build --target test -t bx-monitor-collector-test . && docker run --rm bx-monitor-collector-test

# TestBox, installed from server/box.json as `box install` does locally.
# Pinned so a rebuild doesn't change CommandBox underneath.
FROM ortussolutions/commandbox:jdk21-alpine-3.24.0 AS testbox
WORKDIR /deps
COPY server/box.json ./
RUN box install && rm -rf testbox/tests testbox/bx/tests

FROM app AS test
COPY --from=testbox --chown=app:app /deps/testbox testbox/
COPY --chown=app:app server/tests/ tests/
COPY --chown=app:app server/run-tests.bxs ./
CMD ["boxlang", "run-tests.bxs"]
