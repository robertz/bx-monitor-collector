import { Fragment, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { useRemoveServer, useServer } from '../api/hooks'
import type { RangeName, RouteStats, Server } from '../api/types'
import ErrorType from '../components/ErrorType'
import RouteName from '../components/RouteName'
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
  dbMs: (r: RouteStats) => (r.dbMs !== undefined && r.count > 0 ? r.dbMs / r.count : -1),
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

  const { server, checks, series, bucketMs, topRoutes, errorGroups, range, rangeMs, checkTrouble, database } = detail.data
  // from the protocol's optional fields: a server whose agent sends none of them shows none of what they feed
  const pools = detail.data.pools ?? []
  const slowRequests = detail.data.slowRequests ?? []
  const deploys = detail.data.deploys ?? []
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
    markers: deploys.map((d) => ({
      at: d.at,
      label: `${d.appVersion ? `Started ${d.appVersion}` : 'Restarted'}${d.agentVersion ? ` (agent ${d.agentVersion})` : ''}`,
    })),
  }
  const has = (key: 'gcTimeMs' | 'inFlight' | 'queryCount' | 'queryMs') => series.some((p) => p[key] !== undefined)
  const routesHaveDb = topRoutes.some((r) => r.dbMs !== undefined)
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
          {latest.inFlightCount !== undefined && (
            <Vital
              label="In flight"
              value={count(latest.inFlightCount)}
              detail={latest.inFlightCount > 0 && latest.inFlightOldestMs !== undefined ? `oldest ${duration(latest.inFlightOldestMs / 1000)}` : undefined}
            />
          )}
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
          {has('gcTimeMs') && (
            <Sparkline
              label={`GC time per ${bucketLabel}`}
              points={series.map((p) => ({ at: p.at, value: p.gcTimeMs }))}
              {...span}
              format={millis}
              bars={{ bucketMs }}
            />
          )}
          {has('inFlight') && (
            <Sparkline
              label="Requests in flight"
              points={series.map((p) => ({ at: p.at, value: p.inFlight }))}
              {...span}
              format={(n) => count(Math.round(n))}
            />
          )}
          {has('queryCount') && (
            <Sparkline
              label={`Queries per ${bucketLabel}`}
              points={series.map((p) => ({ at: p.at, value: p.queryCount }))}
              {...span}
              format={count}
              bars={{ bucketMs }}
            />
          )}
          {has('queryMs') && (
            <Sparkline
              label={`Query time per ${bucketLabel}`}
              points={series.map((p) => ({ at: p.at, value: p.queryMs }))}
              {...span}
              format={millis}
              bars={{ bucketMs }}
            />
          )}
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
                <th scope="col" className="check-detail-wide">
                  Detail
                </th>
              </tr>
            </thead>
            {checks.map((check) => (
              <tbody key={check.name} className="check-rows">
                <tr>
                  <td className="mono check-name">
                    {check.name.split(/(?<=[:._/-])/).map((part, i) => (
                      <Fragment key={i}>
                        {i > 0 && <wbr />}
                        {part}
                      </Fragment>
                    ))}
                  </td>
                  <td>
                    <span className={`pill pill-${check.status === 'ok' ? 'online' : check.status}`}>
                      <span className="pill-dot" aria-hidden="true" />
                      {check.status}
                    </span>
                  </td>
                  <td className="num">{check.latencyMs === undefined ? '—' : millis(check.latencyMs)}</td>
                  <td className="check-detail-wide">{check.detail || <span className="muted">—</span>}</td>
                </tr>
                <tr>
                  <td colSpan={4}>
                    {check.detail && <p className="check-detail-narrow">{check.detail}</p>}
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
          {server.appVersion && (
            <div>
              <dt>App version</dt>
              <dd>{server.appVersion}</dd>
            </div>
          )}
          {latest.inFlightCount !== undefined && latest.inFlightCount > 0 && (
            <div>
              <dt>In flight</dt>
              <dd>
                {plural(latest.inFlightCount, 'request')}
                {latest.inFlightCount > 0 && latest.inFlightOldestMs !== undefined && (
                  <>
                    , the oldest running {duration(latest.inFlightOldestMs / 1000)}
                    {latest.inFlightOldestRoute && (
                      <>
                        : <span className="mono">{latest.inFlightOldestRoute}</span>
                      </>
                    )}
                  </>
                )}
              </dd>
            </div>
          )}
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

        {pools.length > 0 && (
          <>
            <h2 className="spaced">Memory pools</h2>
            <dl className="kv kv-wide">
              {pools.map((pool) => (
                <div key={pool.name}>
                  <dt>{pool.name}</dt>
                  <dd>
                    {bytes(pool.usedBytes)}
                    {pool.maxBytes ? (
                      <>
                        {' '}
                        of {bytes(pool.maxBytes)} <span className="muted">({percent(pool.usedBytes / pool.maxBytes)})</span>
                      </>
                    ) : null}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </section>

      <section className="card">
        <h2>Top routes, last hour</h2>
        {topRoutes.length === 0 ? (
          <p className="muted">No request data in the last hour. A server only sends it when it sees request events.</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Route</th>
                  {sortHead('count', 'Requests')}
                  {sortHead('errorCount', 'Errors')}
                  {sortHead('errorRate', 'Error rate')}
                  {sortHead('p95Ms', 'p95, worst')}
                  {routesHaveDb && sortHead('dbMs', 'DB per request')}
                </tr>
              </thead>
              <tbody>
                {routes.map((route) => (
                  <tr key={route.route}>
                    <td className="mono route-cell">
                      <RouteName route={route.route} />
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
                    {routesHaveDb && (
                      <td
                        className="num"
                        title={
                          route.dbMs === undefined
                            ? 'No queries seen for this route in the last hour.'
                            : `${route.dbCount === undefined ? '' : `${plural(route.dbCount, 'query', 'queries')}, `}${millis(route.dbMs)} in the database in the last hour.`
                        }
                      >
                        {route.dbMs === undefined || route.count === 0 ? '—' : millis(route.dbMs / route.count)}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {slowRequests.length > 0 && (
        <section className="card">
          <h2>Slowest requests, last hour</h2>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Route</th>
                  <th scope="col" className="num">
                    Took
                  </th>
                  <th scope="col" className="num">
                    Status
                  </th>
                  <th scope="col" className="num">
                    In the database
                  </th>
                  <th scope="col">When</th>
                </tr>
              </thead>
              <tbody>
                {slowRequests.map((slow, i) => (
                  <tr key={`${slow.at}-${slow.route}-${i}`}>
                    <td className="mono route-cell">{slow.route ? <RouteName route={slow.route} /> : <span className="muted">—</span>}</td>
                    <td className="num">{millis(slow.durationMs)}</td>
                    <td className={`num${slow.status !== undefined && slow.status >= 500 ? ' has-errors' : ''}`}>{slow.status ?? '—'}</td>
                    <td className="num" title={slow.dbCount === undefined ? undefined : plural(slow.dbCount, 'query', 'queries')}>
                      {slow.dbMs === undefined ? '—' : millis(slow.dbMs)}
                    </td>
                    <td className="nowrap">{ago(now - slow.at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {database && (
        <section className="card">
          <h2>Database, last hour</h2>
          <dl className="kv kv-wide">
            {database.count !== undefined && (
              <div>
                <dt>Queries</dt>
                <dd>
                  {count(database.count)}
                  {database.requestCount !== undefined && <span className="muted"> ({count(database.requestCount)} run by requests)</span>}
                </dd>
              </div>
            )}
            {database.totalMs !== undefined && (
              <div>
                <dt>Time in queries</dt>
                <dd>
                  {millis(database.totalMs)}
                  {database.count ? <span className="muted"> ({millis(database.totalMs / database.count)} a query)</span> : null}
                </dd>
              </div>
            )}
            {database.p95Ms !== undefined && (
              <div>
                <dt>p95, worst</dt>
                <dd title="95% of queries took this long or less, in the slowest heartbeat of the hour. The agent reports the upper edge of a timing bucket, not an exact time.">
                  ≤ {millis(database.p95Ms)}
                </dd>
              </div>
            )}
          </dl>

          {database.datasources.length > 0 && (
            <>
              <h2 className="spaced">Datasources</h2>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Datasource</th>
                    <th scope="col" className="num">
                      Queries
                    </th>
                    <th scope="col" className="num">
                      Time
                    </th>
                    <th scope="col" className="num">
                      p95, worst
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {database.datasources.map((source) => (
                    <tr key={source.name}>
                      <td className="mono">{source.name || <span className="muted">none named</span>}</td>
                      <td className="num">{count(source.count)}</td>
                      <td className="num">{millis(source.totalMs)}</td>
                      <td className="num">≤ {millis(source.p95Ms)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {database.slowest.length > 0 && (
            <>
              <h2 className="spaced">Slowest queries</h2>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Query</th>
                      <th scope="col">Datasource</th>
                      <th scope="col" className="num">
                        Took
                      </th>
                      <th scope="col">Route</th>
                      <th scope="col">When</th>
                    </tr>
                  </thead>
                  <tbody>
                    {database.slowest.map((query, i) => (
                      <tr key={`${query.at}-${i}`}>
                        <td className="mono sql-cell">{query.sql || <span className="muted">not sent</span>}</td>
                        <td className="mono">{query.datasource || <span className="muted">—</span>}</td>
                        <td className="num">{millis(query.durationMs)}</td>
                        <td className="mono route-cell">{query.route ? <RouteName route={query.route} /> : <span className="muted">—</span>}</td>
                        <td className="nowrap">{ago(now - query.at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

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
                      <ErrorType type={group.type} /> {group.message}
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
