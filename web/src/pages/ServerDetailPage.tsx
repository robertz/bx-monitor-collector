import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { useRemoveServer, useServer } from '../api/hooks'
import type { RangeName, RouteStats, Server } from '../api/types'
import Sparkline from '../components/Sparkline'
import StatusPill from '../components/StatusPill'
import StatusStrip from '../components/StatusStrip'
import Vital from '../components/Vital'
import { useCollectorNow } from '../lib/clock'
import { ago, bytes, count, dateTime, duration, millis, percent, plural, span as spanOf } from '../lib/format'

const RANGES: RangeName[] = ['1h', '6h', '24h']

const ROUTE_SORTS = {
  count: (r: RouteStats) => r.count,
  errorCount: (r: RouteStats) => r.errorCount,
  errorRate: (r: RouteStats) => (r.count > 0 ? r.errorCount / r.count : 0),
  p95Ms: (r: RouteStats) => r.p95Ms,
} as const
type RouteSort = keyof typeof ROUTE_SORTS

export default function ServerDetailPage() {
  const { id = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const asked = RANGES.find((r) => r === params.get('range'))
  const detail = useServer(id, asked)
  const now = useCollectorNow(detail.data?.now, detail.dataUpdatedAt)
  const [routeSort, setRouteSort] = useState<RouteSort>('count')

  if (detail.isPending) {
    return <p className="page-note">Loading server…</p>
  }
  if (detail.isError) {
    const missing = detail.error instanceof ApiError && detail.error.status === 404
    return (
      <p className="page-note" role="alert">
        {missing ? 'This server isn’t known to the collector.' : `Couldn’t load this server: ${detail.error.message}`} <Link to="/">Back to servers</Link>
      </p>
    )
  }

  const { server, checks, series, bucketMs, topRoutes, errorGroups, range, rangeMs, checkTrouble } = detail.data
  const talking = server.state === 'online' || server.state === 'stale'
  const uptime =
    server.uptimeSec === undefined || server.lastHeartbeatAt === undefined
      ? undefined
      : talking
        ? server.uptimeSec + (now - server.lastHeartbeatAt) / 1000
        : server.uptimeSec
  const latest = server.latest
  const heap = latest.heapUsed !== undefined && latest.heapMax ? latest.heapUsed / latest.heapMax : undefined
  // a server that says it is degraded or down is trouble even while its heartbeats arrive
  const tone = server.state === 'online' && server.reportedStatus && server.reportedStatus !== 'ok' ? server.reportedStatus : server.state
  const rangeLabel = spanOf(rangeMs)
  const bucketLabel = spanOf(bucketMs)
  const span = {
    from: detail.data.now - rangeMs,
    to: detail.data.now,
    // a server that reports less often than a point is wide has no gap between its points
    gapMs: Math.max(bucketMs, server.heartbeatIntervalSec * 1000) * 2.5,
    spanLabel: rangeLabel,
  }
  const heapMax = Math.max(0, ...series.map((p) => p.heapMax ?? 0))
  const reported = new Set(series.map((p) => p.at))
  const busiest = Math.max(1, ...topRoutes.map((r) => r.count))
  const routes = [...topRoutes].sort((a, b) => ROUTE_SORTS[routeSort](b) - ROUTE_SORTS[routeSort](a) || b.count - a.count)

  function setRange(next: RangeName) {
    const query = new URLSearchParams(params)
    query.set('range', next)
    setParams(query, { replace: true })
  }

  const sortHead = (key: RouteSort, label: string) => (
    <th scope="col" className="num" aria-sort={routeSort === key ? 'descending' : undefined}>
      <button type="button" className="sort" onClick={() => setRouteSort(key)}>
        {label}
        <span aria-hidden="true">{routeSort === key ? ' ▾' : ''}</span>
      </button>
    </th>
  )

  return (
    <>
      <p className="crumb">
        <Link to="/">Servers</Link> <span aria-hidden="true">/</span>
      </p>
      <header className={`card toned hero tone-${tone}${talking ? '' : ' is-quiet'}`}>
        <div className="page-head">
          <h1>{server.name}</h1>
          <StatusPill state={server.state} reported={server.reportedStatus} />
          {server.host && <span className="card-host">{server.host}</span>}
        </div>
        <div className="tags">
          {server.environment && <span className="tag tag-env">{server.environment}</span>}
          {server.tags.map((name) => (
            <span key={name} className="tag">
              {name}
            </span>
          ))}
        </div>
        {server.state === 'stale' && <p className="card-absence">Heartbeat overdue: nothing for {duration((now - server.lastSeenAt) / 1000)}.</p>}
        {server.state === 'stopped' && server.stoppedAt !== undefined && (
          <p className="card-absence">
            Shut down {ago(now - server.stoppedAt)}
            {server.stopReason ? ` (${server.stopReason})` : ''}. The numbers below are the last it reported.
          </p>
        )}
        {server.state === 'lost' && <p className="card-absence">No heartbeat since {dateTime(server.lastSeenAt)}, and it never said it was shutting down.</p>}
        <dl className="vitals vitals-wide" aria-label={talking ? 'Now' : 'When last reported'}>
          <Vital
            label="Heap"
            value={heap === undefined ? '—' : percent(heap)}
            detail={latest.heapUsed !== undefined && latest.heapMax ? `${bytes(latest.heapUsed)} of ${bytes(latest.heapMax)}` : undefined}
            fraction={heap}
          />
          <Vital
            label="CPU"
            value={latest.cpuLoad === undefined ? '—' : percent(latest.cpuLoad)}
            detail={latest.threadCount === undefined ? undefined : plural(latest.threadCount, 'thread')}
            fraction={latest.cpuLoad}
          />
          <Vital
            label="p95"
            value={latest.p95Ms === undefined ? '—' : millis(latest.p95Ms)}
            detail={latest.p50Ms === undefined ? undefined : `p50 ${millis(latest.p50Ms)}`}
          />
          <Vital label={talking ? 'Uptime' : 'Ran for'} value={uptime === undefined ? '—' : duration(uptime)} detail={`seen ${ago(now - server.lastSeenAt)}`} />
          <Vital
            label="Errors, 24 h"
            value={count(server.errors24h)}
            detail={server.newErrors24h > 0 ? `${count(server.newErrors24h)} new` : `${plural(errorGroups.length, 'open group')}`}
            tone={server.newErrors24h > 0 ? 'high' : undefined}
          />
        </dl>
      </header>

      <section className="card">
        <div className="card-head">
          <h2>Last {rangeLabel}</h2>
          <div className="segmented" role="group" aria-label="Time range">
            {RANGES.map((name) => (
              <button key={name} type="button" aria-pressed={range === name} onClick={() => setRange(name)}>
                {name.replace('h', ' h')}
              </button>
            ))}
          </div>
        </div>
        <div className="sparks">
          <Sparkline label="Heap used" points={series.map((p) => ({ at: p.at, value: p.heapUsed }))} {...span} format={bytes} ceiling={heapMax || undefined} />
          <Sparkline label="p95 response" points={series.map((p) => ({ at: p.at, value: p.p95Ms }))} {...span} format={millis} />
          <Sparkline
            label={`Requests per ${bucketLabel}`}
            points={series.map((p) => ({ at: p.at, value: p.requestCount }))}
            {...span}
            format={count}
            bars={{ bucketMs, failed: series.map((p) => ({ at: p.at, value: p.requestErrorCount })) }}
          />
          <Sparkline
            label={`Errors per ${bucketLabel}`}
            points={series.map((p) => ({ at: p.at, value: p.errors }))}
            {...span}
            format={count}
            bars={{ bucketMs, tone: 'bad' }}
          />
          <Sparkline label="CPU" points={series.map((p) => ({ at: p.at, value: p.cpuLoad }))} {...span} format={percent} ceiling={1} />
          <Sparkline label="Threads" points={series.map((p) => ({ at: p.at, value: p.threadCount }))} {...span} format={(n) => count(Math.round(n))} />
          <Sparkline label="Non-heap" points={series.map((p) => ({ at: p.at, value: p.nonHeapUsed }))} {...span} format={bytes} />
          <Sparkline
            label="Request error rate"
            points={series.map((p) => ({ at: p.at, value: p.requestCount ? (p.requestErrorCount ?? 0) / p.requestCount : undefined }))}
            {...span}
            format={rate}
          />
        </div>
      </section>

      <section className="card">
        <h2>Checks</h2>
        {checks.length === 0 ? (
          <p className="muted">This server reports no checks.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th scope="col">Check</th>
                <th scope="col">Status</th>
                <th scope="col" className="num">
                  Latency
                </th>
                <th scope="col">Detail</th>
              </tr>
            </thead>
            {checks.map((check) => (
              <tbody key={check.name} className="check-rows">
                <tr>
                  <td className="mono">{check.name}</td>
                  <td>
                    <span className={`pill pill-${check.status === 'ok' ? 'online' : check.status}`}>
                      <span className="pill-dot" aria-hidden="true" />
                      {check.status}
                    </span>
                  </td>
                  <td className="num">{check.latencyMs === undefined ? '—' : millis(check.latencyMs)}</td>
                  <td>{check.detail || <span className="muted">—</span>}</td>
                </tr>
                <tr>
                  <td colSpan={4}>
                    <StatusStrip
                      label={`${check.name} over the last ${rangeLabel}`}
                      from={span.from}
                      to={span.to}
                      bucketMs={bucketMs}
                      reported={reported}
                      trouble={new Map((checkTrouble.find((t) => t.name === check.name)?.points ?? []).map((p) => [p.at, p.status]))}
                    />
                  </td>
                </tr>
              </tbody>
            ))}
          </table>
        )}
        {checks.length > 0 && (
          <p className="strip-axis muted" aria-hidden="true">
            <span>{rangeLabel} ago</span>
            <span>now</span>
          </p>
        )}
      </section>

      <section className="card">
        <h2>Runtime</h2>
        <dl className="kv kv-wide">
          <div>
            <dt>Last seen</dt>
            <dd>
              {ago(now - server.lastSeenAt)} <span className="muted">({dateTime(server.lastSeenAt)})</span>
            </dd>
          </div>
          <div>
            <dt>{talking ? 'Uptime' : 'Uptime, last'}</dt>
            <dd>{uptime === undefined ? '—' : duration(uptime)}</dd>
          </div>
          <div>
            <dt>Host</dt>
            <dd>{server.host || '—'}</dd>
          </div>
          <div>
            <dt>BoxLang</dt>
            <dd>{server.runtime.boxlangVersion || '—'}</dd>
          </div>
          <div>
            <dt>Java</dt>
            <dd>{server.runtime.javaVersion || '—'}</dd>
          </div>
          <div>
            <dt>OS</dt>
            <dd>{server.runtime.os || '—'}</dd>
          </div>
          <div>
            <dt>Runtime type</dt>
            <dd>{server.runtime.runtimeType}</dd>
          </div>
          <div>
            <dt>Heartbeat every</dt>
            <dd>{server.heartbeatIntervalSec} s</dd>
          </div>
          <div>
            <dt>Agent</dt>
            <dd>
              {server.agentVersion || '—'} <span className="muted mono">{server.agentId}</span>
            </dd>
          </div>
        </dl>

        <h2 className="spaced">Modules</h2>
        {server.modules.length === 0 ? (
          <p className="muted">No modules reported.</p>
        ) : (
          <ul className="modules">
            {server.modules.map((module) => (
              <li key={module.name}>
                <span className="mono">{module.name}</span> <span className="muted">{module.version}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Top routes, last hour</h2>
        {topRoutes.length === 0 ? (
          <p className="muted">No request data in the last hour. A server only sends it when it sees request events.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th scope="col">Route</th>
                {sortHead('count', 'Requests')}
                {sortHead('errorCount', 'Errors')}
                {sortHead('errorRate', 'Error rate')}
                {sortHead('p95Ms', 'p95, worst')}
              </tr>
            </thead>
            <tbody>
              {routes.map((route) => (
                <tr key={route.route}>
                  <td className="mono">
                    {route.route}
                    <span className="route-share" aria-hidden="true">
                      <span style={{ width: `${Math.max((route.count / busiest) * 100, 1)}%` }} />
                      {route.errorCount > 0 && <span className="route-failed" style={{ width: `${Math.max((route.errorCount / busiest) * 100, 0.6)}%` }} />}
                    </span>
                  </td>
                  <td className="num">{count(route.count)}</td>
                  <td className={`num${route.errorCount > 0 ? ' has-errors' : ''}`}>{count(route.errorCount)}</td>
                  <td className={`num${route.errorCount > 0 ? ' has-errors' : ''}`}>{route.count > 0 ? rate(route.errorCount / route.count) : '—'}</td>
                  <td
                    className="num"
                    title="95% of requests took this long or less, in the slowest heartbeat of the hour. The agent reports the upper edge of a timing bucket, not an exact time."
                  >
                    ≤ {millis(route.p95Ms)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Open errors</h2>
          <Link to={`/errors?server=${server.id}&state=all`}>All of this server’s errors</Link>
        </div>
        {errorGroups.length === 0 ? (
          <p className="muted">No open errors within retention.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th scope="col">Error</th>
                <th scope="col" className="num">
                  Count
                </th>
                <th scope="col">Last seen</th>
              </tr>
            </thead>
            <tbody>
              {errorGroups.map((group) => (
                <tr key={group.id}>
                  <td>
                    <Link to={`/errors?server=${server.id}&open=${group.id}`}>
                      <span className="error-type">{group.type || 'error'}</span> {group.message}
                    </Link>
                  </td>
                  <td className="num">{count(group.count)}</td>
                  <td className="nowrap">{ago(now - group.lastSeenAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <RemoveServer server={server} />
    </>
  )
}

/** 0.0152 → "1.5%"; whole numbers once it's 10% or more. */
function rate(fraction: number): string {
  const value = fraction * 100
  return `${value >= 10 || value === 0 ? Math.round(value) : value.toFixed(1)}%`
}

function RemoveServer({ server }: { server: Server }) {
  const [asking, setAsking] = useState(false)
  const remove = useRemoveServer()
  const navigate = useNavigate()
  const running = server.state === 'online' || server.state === 'stale'
  return (
    <section className="card danger">
      <h2>Remove this server</h2>
      <p>
        Deletes {server.name} from the collector with its heartbeats and errors.{' '}
        {running
          ? 'It is still reporting, so it will register again within a heartbeat or two, with none of its history.'
          : 'If it ever reports again, it registers as new.'}
      </p>
      {remove.isError && (
        <p className="form-error" role="alert">
          Couldn’t remove it: {remove.error.message}
        </p>
      )}
      {asking ? (
        <p className="confirm">
          <button
            type="button"
            className="button destructive"
            disabled={remove.isPending}
            onClick={() => remove.mutate(server.id, { onSuccess: () => navigate('/', { replace: true }) })}
          >
            {remove.isPending ? 'Removing…' : `Remove ${server.name}`}
          </button>
          <button type="button" className="button" disabled={remove.isPending} onClick={() => setAsking(false)}>
            Keep it
          </button>
        </p>
      ) : (
        <button type="button" className="button" onClick={() => setAsking(true)}>
          Remove server…
        </button>
      )}
    </section>
  )
}
