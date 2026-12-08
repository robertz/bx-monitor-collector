# bx-monitor-collector

A self-hosted collector and dashboard for BoxLang servers running the `bx-monitor` module. Servers push register, heartbeat and error payloads to it; it stores them and shows every server on one page: which are up, which have gone quiet, their heap, their request timings and their errors.

You run it yourself. It makes no outbound requests and reports to nobody. It is one container with one volume (SQLite), or it can use a MySQL or MariaDB you already run.

![The servers page: one card per server with its state, heap, uptime and errors](docs/screenshots/servers.png)

| One server | Errors |
| --- | --- |
| ![A server's page: charts, runtime, health checks and top routes](docs/screenshots/server.png) | ![The errors page: grouped errors with a trend and recent occurrences](docs/screenshots/errors.png) |

The screenshots show the sample data from [the fake agent](#see-it-with-sample-data).

## Quick start

You need Docker. Pick an API key (`openssl rand -hex 32` makes one) and a password for the dashboard, then:

```bash
docker run -d --name bx-monitor-collector --restart unless-stopped \
  -p 8080:8080 -v bx-monitor-data:/data \
  -e MONITOR_API_KEYS=<key> -e MONITOR_ADMIN_USER=admin -e MONITOR_ADMIN_PASSWORD=<password> \
  ghcr.io/robertz/bx-monitor-collector:latest
```

Open <http://localhost:8080> and log in with the admin username and password. Everything it stores is in the `bx-monitor-data` volume.

The collector refuses to start without an API key and an admin login. It never runs open.

The image is built for amd64 and arm64. `latest` follows `main`; a release also has its version as a tag (`:0.1.0`), which is the one to pin in production.

### With Compose

```bash
git clone https://github.com/robertz/bx-monitor-collector.git
cd bx-monitor-collector
cp .env.example .env
```

Open `.env` and set the three required values:

```ini
MONITOR_API_KEYS=<a long random string; `openssl rand -hex 32` makes one>
MONITOR_ADMIN_USER=admin
MONITOR_ADMIN_PASSWORD=<a password for the dashboard>
```

Then start it:

```bash
docker compose up -d
```

That pulls the published image. To build the image from the checkout instead, run `docker compose up -d --build`.

### See it with sample data

The dashboard is empty until a server registers. To fill it with six pretend servers:

```bash
docker exec -it bx-monitor-collector boxlang scripts/fake-agent.bxs
```

With Compose, that is `docker compose exec collector boxlang scripts/fake-agent.bxs`.

Leave it running and watch the dashboard. Most servers stay online, one reports a degraded check and errors, one skips heartbeats (in and out of `stale`), one deregisters (`stopped`) and one goes silent (`stale` after a minute, `lost` after two and a half). The first is deployed after a few heartbeats, which marks its charts. The second has a request that never finishes. The third sends none of the protocol's optional fields, so its page shows what an older `bx-monitor` gives. Stop it with Ctrl+C.

To see every state within half a minute, start the collector with `MONITOR_HEARTBEAT_INTERVAL_SEC=5` (in `.env`, or as another `-e`) before starting the fake agent. Set it back afterwards: real servers are told to use whatever interval is set here.

### With MySQL or MariaDB

SQLite is the default and is enough for dozens of servers. To use MySQL instead, also set `MONITOR_DB_PASSWORD` in `.env`, then:

```bash
docker compose -f docker-compose.mysql.yml up -d
```

That file starts its own MySQL 8.4. To use a database server you already run, remove its `mysql` service and set `MONITOR_DB_HOST`, `MONITOR_DB_PORT`, `MONITOR_DB_NAME` and `MONITOR_DB_USER` on the collector. The database must exist; the collector creates its tables on start. For MariaDB the driver setting is still `mysql`.

## Pointing servers at it

Install the [`bx-monitor`](https://github.com/robertz/bx-monitor) module on a BoxLang server (`install-bx-module bx-monitor`) and give it the collector's address and your key from the dashboard's Keys page (or one of the keys in `MONITOR_API_KEYS`), in that server's `boxlang.json`:

```json
{
    "modules": {
        "bxMonitor": {
            "settings": {
                "collectorUrl": "https://monitor.example.com",
                "apiKey": "${env.BX_MONITOR_KEY}",
                "serverName": "feedhouse-prod",
                "environment": "production"
            }
        }
    }
}
```

`collectorUrl` is the collector's base address, without `/api/v1`. The module's own README covers the rest of its settings, health checks and redaction.

The server registers when it starts and heartbeats at the interval the collector tells it. Everything it sends is described in [docs/PROTOCOL.md](docs/PROTOCOL.md), which is all you need to write your own emitter or your own collector.

## Settings

All settings are environment variables. `.env.example` lists them with comments.

| Variable | Default | What it does |
|---|---|---|
| `MONITOR_API_KEYS` | none, required | Keys agents send as `Authorization: Bearer <key>`. Comma-separated for more than one. The collector's own card uses the first; make your own key on the dashboard's Keys page and use it in your applications instead. |
| `MONITOR_ADMIN_USER` | none, required | The dashboard's only username. |
| `MONITOR_ADMIN_PASSWORD` | none, required | Its password. Hashed in memory at start; never stored. |
| `PORT` | `8080` | Port the collector listens on. Compose fixes it at 8080 inside the container; change the published port in the compose file. |
| `MONITOR_TRUST_PROXY` | `0` | Number of reverse proxies in front. Set `1` behind nginx, Caddy or a Cloudflare Tunnel. |
| `MONITOR_DB_DRIVER` | `sqlite` | `sqlite` or `mysql` (also MariaDB). |
| `MONITOR_DB_PATH` | `/data/monitor.db` in Docker | SQLite database file. |
| `MONITOR_DB_HOST`, `_PORT`, `_NAME`, `_USER`, `_PASSWORD` | `127.0.0.1`, `3306`, `bxmonitor`, `root`, empty | MySQL connection. |
| `MONITOR_HEARTBEAT_INTERVAL_SEC` | `30` | Interval agents are told to heartbeat at, 5 to 3600 seconds (the range `bx-monitor` accepts). `stale` and `lost` are 2× and 5× this. |
| `HEARTBEAT_RETENTION_DAYS` | `7` | Heartbeats and deploy markers older than this are deleted. |
| `ERROR_RETENTION_DAYS` | `30` | Error samples older than this, and error groups not seen for this long, are deleted. |
| `MONITOR_ERROR_SAMPLES` | `20` | Samples (stack trace and context) kept per error group. The count keeps every occurrence. |
| `MONITOR_MAX_BODY_BYTES` | `1048576` | Largest request body accepted. Larger is answered `413`. |
| `MONITOR_SESSION_DAYS` | `30` | How long a dashboard login lasts. |
| `MONITOR_MAX_LOGIN_ATTEMPTS` | `10` | Login attempts allowed per address in 15 minutes. |
| `MONITOR_MAX_NEW_SESSIONS` | `60` | Dashboard sessions one address can start in 15 minutes. |
| `MONITOR_ALERT_WEBHOOK_URL` | empty | Where alerts are POSTed. Empty means no alerts are sent. See [Alerts](#alerts). |
| `MONITOR_ALERT_WEBHOOK_FORMAT` | `json` | `json`, `slack` or `discord`: the body the webhook expects. |
| `MONITOR_PUBLIC_URL` | empty | The dashboard's address (`https://monitor.example.com`), for the link in each alert. |
| `MONITOR_ALERT_HEAP_PERCENT` | empty | Alert when heap used is above this percentage of its maximum, 1 to 100. Empty means no heap alert. See [Alerts](#alerts). |
| `MONITOR_ALERT_P95_MS` | empty | Alert when p95 is above this many milliseconds. Empty means no p95 alert. |
| `MONITOR_ALERT_INFLIGHT_SEC` | empty | Alert when the oldest request still running has been running longer than this many seconds. Empty means no such alert. |
| `MONITOR_SELF` | `true` | The collector reports to itself and has a card of its own (tagged `collector`). `false` turns that off. |
| `MONITOR_SELF_NAME` | `bx-monitor-collector` | The name on that card. |
| `MONITOR_REQUEST_LOG` | `access` | `access` (a line per request), `json`, or `false`. |
| `MONITOR_ENV` | `production` | `development` puts real error messages in `500` responses. |

Retention matters: ten servers at a 30-second interval write about 29,000 heartbeat rows a day. The prune runs when the collector starts and every hour after.

## Behind a reverse proxy or Cloudflare Tunnel

The collector speaks plain HTTP. Put TLS in front of it with a reverse proxy or a tunnel, and set `MONITOR_TRUST_PROXY=1` so that the session cookie is marked `Secure` and the login rate limit sees each visitor's own address.

The two halves have different audiences, and you can expose them separately:

| Path | Who needs it | Protected by |
|---|---|---|
| `/api/v1/*` | Your servers' agents | API key |
| `/health` | Your proxy's health check | nothing; answers `ok` |
| everything else (`/`, `/assets/*`, `/api/ui/*`) | You, in a browser | admin login |

Only `/api/v1/*` has to be reachable by agents. If your servers reach the collector over the internet, publish just that path and keep the dashboard on your private network or VPN. With a Cloudflare Tunnel, route the public hostname's `/api/v1/*` to the collector and either leave the rest unrouted or put it behind Cloudflare Access. With nginx:

```nginx
location /api/v1/ {
    proxy_pass http://127.0.0.1:8080;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 1m;
}
```

Keep the proxy's body limit at or above `MONITOR_MAX_BODY_BYTES`, or the proxy answers `413` before the collector can.

The dashboard holds one long request open, `/api/ui/stream`, over which the collector says when something changed. It sends a line at least every 20 seconds and ends each stream after 5 minutes, so an ordinary idle timeout (nginx's 60 seconds, Cloudflare's 100) leaves it alone; a proxy that buffers responses should not buffer that path (the collector sends `X-Accel-Buffering: no`, which nginx obeys). If the stream can't get through, the dashboard polls every 10 seconds instead and nothing else changes.

## Deploying

`production/` holds what one server needs to run the collector from `main` behind a Cloudflare Tunnel, building the image on the server instead of pulling the published one. It uses a MySQL container that is already running on that server, reached over its Docker network (`docker-mysql_default` unless `.env` sets `MYSQL_NETWORK`). Set it up once:

```bash
mkdir -p ~/containers/bx-monitor-collector && cd ~/containers/bx-monitor-collector
curl -fsSLO https://raw.githubusercontent.com/robertz/bx-monitor-collector/main/production/deploy.sh
curl -fsSL -o production.env https://raw.githubusercontent.com/robertz/bx-monitor-collector/main/production/production.env.example
chmod +x deploy.sh && chmod 600 production.env
```

Make the collector a database and a user of its own on that MySQL (it creates its tables on start):

```sql
CREATE DATABASE bxmonitor_production CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'bxmonitor'@'%' IDENTIFIED BY '<a long random password>';
GRANT ALL PRIVILEGES ON bxmonitor_production.* TO 'bxmonitor'@'%';
```

Fill in `production.env` (the API key, the admin login and the `MONITOR_DB_*` values), put the tunnel's connector token in `.env` as `TUNNEL_TOKEN=...`, and point the tunnel's public hostname at `http://collector:8080`. Then, now and for every later deploy:

```bash
./deploy.sh
```

It pulls `main` into `src/`, builds the image, runs the specs in it and only then replaces the running collector; if the specs fail, the collector is left as it was. `SKIP_TESTS=1 ./deploy.sh` skips them. `./compose.sh` is `docker compose` for the deployment (`./compose.sh logs -f collector`). `.env` can also set `REPO_REF`, `COLLECTOR_MEMORY` (1g) and `COLLECTOR_CPUS` (1).

The collector runs on a MySQL in ANSI mode with `sql_require_primary_key` on; the specs pass against one set up that way.

## Data and backups

**SQLite.** Everything is in the `/data` volume: `monitor.db` and its `-wal` and `-shm` files. Stop the collector before copying them, so the copy is consistent:

```bash
docker compose stop
docker compose cp collector:/data ./bx-monitor-backup
docker compose start
```

Heartbeats sent while it is stopped are lost; servers show as `stale` or `lost` until their next one arrives.

**MySQL.** The `production/` deployment has a `backup` service that dumps the database to `backups/` every night at `BACKUP_HOUR_UTC` (8) and keeps `BACKUP_KEEP_DAYS` (14) days of them. `deploy.sh` also takes one before it replaces a running collector with a new image, and stops if that dump fails. The dumps are on the same disk as the database, so copy them elsewhere if losing the host matters. To take one now, and to restore one (stop the collector first, so nothing writes while it loads):

```bash
./compose.sh run --rm backup now
./compose.sh stop collector
gunzip -c backups/bxmonitor_production-2026-12-05.sql.gz | docker exec -i do-mirror-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" bxmonitor_production'
./compose.sh start collector
```

Wiping the database is safe either way: each agent gets `409` on its next heartbeat, registers again, and reappears.

## Development

The layout follows the other BoxExpress projects: `server/` is the BoxLang app (BoxExpress), `web/` is the React dashboard (Vite).

```bash
# once
cd server
install-bx-module boxlang-express bx-sqlite bx-mysql bx-password-encrypt --local
box install                       # TestBox
cp ../.env.example .env           # set the three required values; MONITOR_ENV=development helps
cd ../web && npm install

# run
cd server && ./start.sh           # API on :8080, SQLite at server/data/monitor.db
cd web && npm run dev             # dashboard on :5173, proxying /api to :8080
cd server && boxlang scripts/fake-agent.bxs
```

Tests:

```bash
cd server
boxlang run-tests.bxs                                             # SQLite
MONITOR_TEST_DRIVER=mysql MONITOR_TEST_DB_PASSWORD=... boxlang run-tests.bxs   # MySQL, database bxmonitor_test
```

Or in the production image: `docker build --target test -t bx-monitor-collector-test . && docker run --rm bx-monitor-collector-test`.

Schema changes are numbered SQL files in `server/migrations/sqlite/` and `server/migrations/mysql/`, applied at start. A change needs the same number in both folders.

## Using the dashboard

- **Servers** lists every server as cards or as a table, trouble first. Click a count beside the heading (`1 lost`) to see only those servers; search by name or host, filter by environment or tag, and sort by status, errors, heap or last seen. Each card is coloured by its state and leads with heap, CPU and p95, then draws the last hour's requests in 5-minute bars, the failed ones in red at the foot of each bar. A server that is stale, lost or stopped says so across the card, with how long it has been quiet. The 24-hour error count turns red only when it needs a look: errors not seen before today (`2 new`), or more this hour than the hour before (`rising`). A server that has gone quiet keeps the numbers it last reported, dimmed, and says how long it has been down. The browser tab's title and icon carry the worst state, so a pinned tab is enough to notice a lost server.
- **A server's page** opens with the same card, wider: its state, then heap, CPU, p95, uptime and the day's errors as large numbers. Below, it draws heap, non-heap, p95, requests, errors, request error rate, CPU and threads over the last 1, 6 or 24 hours (it opens on the shortest range that holds the data); point at a chart to read a value and its time. It shows when each check was not ok, and ranks its routes by requests, errors, error rate or p95. "Remove server" deletes it with its history; a server that is still running registers again on its next heartbeat.
- **What a newer `bx-monitor` adds to that page.** Each part appears only for a server that sends it. The card gains the requests in flight and how long the oldest has been running; its route is under Runtime, with the app version and the memory pools as they are now. The charts gain GC time, requests in flight, queries and query time. A dashed line on every chart marks where the server started again or a new app version started; point at it to read the version. The routes table gains the database time per request. "Slowest requests" lists the last hour's slowest with their status and database time. "Database" has the hour's query count and time, the same per datasource, and the slowest queries. On a card of the servers page, the requests in flight are beside the hour's request count while there are any.
- **Errors** groups the same error across servers. A request that ran too long is listed there too, labelled *stuck request* instead of an error type: nothing was thrown, and its stack trace is where the request was. Filter by server, environment, type, text and time. Opening an error shows each distinct stack trace once, with the times it happened and whatever differed between occurrences. *Copy link* gives an address that opens that error. *Resolve* hides an error until it happens again; *Mute* hides it even if it keeps happening. The bars beside each error are its occurrences over the chosen time.
- **Keys** gives each person an API key to use in every application they run. Add a key and it is shown once, with the `bx-monitor` settings to paste; a new application needs nothing more than that key, and appears the first time it reports. The list shows which servers report with each key and when it was last used, and a key can be renamed. Revoking a key cuts all of its servers off at their next heartbeat (they get `401`), and a revoked key can then be removed. Keys from `MONITOR_API_KEYS` keep working beside them and are changed only in the collector's settings.
- **The top bar** says when the page last heard from the collector, and turns amber when it has stopped updating. The page updates within a couple of seconds of a heartbeat, an error or a server changing state; point at the note to see whether it is live or polling. *Theme* switches between the system's setting, light and dark.

## The collector's own card

The image includes the `bx-monitor` module pointed at the collector itself, so it appears on its own dashboard like any other server: heap, CPU, request timings per route, its errors, and a `database` check. It uses the first of `MONITOR_API_KEYS`. `MONITOR_SELF=false` turns it off.

It can't tell you the collector is down: when it stops, so does the thing that would notice. Watch `/health` from somewhere else for that. A collector run from a checkout (`boxlang server.bxs`) has no card unless you install the module there.

## Alerts

Set `MONITOR_ALERT_WEBHOOK_URL` and the collector POSTs a message there when:

- a server is **lost** (five heartbeats missed), and when it is back. A server that shut down on purpose says nothing.
- a **check** stops being `ok`, and when it is `ok` again.
- an **error** appears that hasn't been seen before, or returns after being resolved: one message per server, naming up to five. Muted errors stay quiet.
- a **threshold** you set is crossed, and when the number is back under it. There are three, each off until its variable is set: heap used (`MONITOR_ALERT_HEAP_PERCENT`), p95 (`MONITOR_ALERT_P95_MS`) and the age of the oldest request still running (`MONITOR_ALERT_INFLIGHT_SEC`, which needs a `bx-monitor` that reports requests in flight). A threshold is crossed when a server's last two heartbeats are both over it, so one bad sample says nothing. It has recovered as soon as one heartbeat is not over it.

For the first five and a half minutes after it starts the collector calls nothing lost: after it has been down, every agent needs a while to get through again.

It looks once per heartbeat interval. What it has already said is kept in the database, so a restart doesn't repeat it, and a message the webhook didn't accept (anything but a `2xx`, or no answer in 10 seconds) is tried again on the next look. The first time it sees a server, a check or a threshold it only notes the state; errors already there when alerting arrives are not announced.

`MONITOR_ALERT_WEBHOOK_FORMAT` picks the body:

| Format | Body | For |
|---|---|---|
| `json` | `{ "event", "text", "at", "server": { "id", "name", "environment", "host" }, "link", ... }` with `check`, `errors` or `threshold` (`{ "name", "value", "limit" }`) where they apply | your own receiver, ntfy with a template, n8n, Zapier |
| `slack` | `{ "text" }` | Slack incoming webhooks, Mattermost, Google Chat |
| `discord` | `{ "content" }` | Discord webhooks |

`event` is `server.lost`, `server.recovered`, `check.failing`, `check.recovered`, `errors.new`, `threshold.exceeded` or `threshold.recovered`. A threshold's `name` is `heap` (percent), `p95` (milliseconds) or `inFlight` (seconds). To see that the webhook is reachable, send it a test message:

```bash
docker compose exec collector boxlang scripts/test-alert.bxs
```

## Not in v1

More than one user, charts beyond the sparklines, more than one collector process behind a load balancer (the change stream only knows what its own process received), Prometheus export, and multi-tenancy.
