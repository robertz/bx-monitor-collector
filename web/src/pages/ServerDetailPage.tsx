import { Link, useParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { useServer } from '../api/hooks'
import HeapBar from '../components/HeapBar'
import Sparkline from '../components/Sparkline'
import StatusPill from '../components/StatusPill'
import { useCollectorNow } from '../lib/clock'
import { ago, bytes, count, dateTime, duration, millis } from '../lib/format'

const DAY_MS = 86_400_000

export default function ServerDetailPage() {
  const { id = '' } = useParams()
  const detail = useServer(id)
  const now = useCollectorNow(detail.data?.now, detail.dataUpdatedAt)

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

  const { server, checks, series, bucketMs, topRoutes, errorGroups } = detail.data
  const talking = server.state === 'online' || server.state === 'stale'
  const uptime =
    talking && server.uptimeSec !== undefined && server.lastHeartbeatAt !== undefined ? server.uptimeSec + (now - server.lastHeartbeatAt) / 1000 : undefined
  const span = { from: detail.data.now - DAY_MS, to: detail.data.now, gapMs: bucketMs * 2.5 }
  const heapMax = Math.max(0, ...series.map((p) => p.heapMax ?? 0))

  return (
    <>
      <p className="crumb">
        <Link to="/">Servers</Link> <span aria-hidden="true">/</span>
      </p>
      <div className="page-head">
        <h1>{server.name}</h1>
        <StatusPill state={server.state} reported={server.reportedStatus} />
      </div>
      <div className="tags">
        {server.environment && <span className="tag tag-env">{server.environment}</span>}
        {server.tags.map((name) => (
          <span key={name} className="tag">
            {name}
          </span>
        ))}
      </div>
      {server.state === 'stopped' && server.stoppedAt !== undefined && (
        <p className="notice">
          Shut down {ago(now - server.stoppedAt)}
          {server.stopReason ? ` (${server.stopReason})` : ''}. The numbers below are the last it reported.
        </p>
      )}
      {server.state === 'lost' && (
        <p className="notice notice-lost">No heartbeat since {dateTime(server.lastSeenAt)}, and it never said it was shutting down.</p>
      )}

      <section className="card">
        <h2>Last 24 hours</h2>
        <div className="sparks">
          <Sparkline label="Heap used" points={series.map((p) => ({ at: p.at, value: p.heapUsed }))} {...span} format={bytes} ceiling={heapMax || undefined} />
          <Sparkline label="p95 response" points={series.map((p) => ({ at: p.at, value: p.p95Ms }))} {...span} format={millis} />
          <Sparkline
            label={`Requests per ${Math.round(bucketMs / 60000)} min`}
            points={series.map((p) => ({ at: p.at, value: p.requestCount }))}
            {...span}
            format={count}
          />
        </div>
      </section>

      <div className="columns">
        <section className="card">
          <h2>Runtime</h2>
          <HeapBar used={server.latest.heapUsed} max={server.latest.heapMax} />
          <dl className="kv">
            <dt>Last seen</dt>
            <dd>
              {ago(now - server.lastSeenAt)} <span className="muted">({dateTime(server.lastSeenAt)})</span>
            </dd>
            <dt>Uptime</dt>
            <dd>{uptime === undefined ? '—' : duration(uptime)}</dd>
            <dt>Host</dt>
            <dd>{server.host || '—'}</dd>
            <dt>BoxLang</dt>
            <dd>{server.runtime.boxlangVersion || '—'}</dd>
            <dt>Java</dt>
            <dd>{server.runtime.javaVersion || '—'}</dd>
            <dt>OS</dt>
            <dd>{server.runtime.os || '—'}</dd>
            <dt>Runtime type</dt>
            <dd>{server.runtime.runtimeType}</dd>
            <dt>Non-heap</dt>
            <dd>{server.latest.nonHeapUsed === undefined ? '—' : bytes(server.latest.nonHeapUsed)}</dd>
            <dt>Threads</dt>
            <dd>{server.latest.threadCount ?? '—'}</dd>
            <dt>CPU</dt>
            <dd>{server.latest.cpuLoad === undefined ? '—' : `${Math.round(server.latest.cpuLoad * 100)}%`}</dd>
            <dt>Heartbeat every</dt>
            <dd>{server.heartbeatIntervalSec} s</dd>
            <dt>Agent</dt>
            <dd>
              {server.agentVersion || '—'} <span className="muted mono">{server.agentId}</span>
            </dd>
          </dl>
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
              <tbody>
                {checks.map((check) => (
                  <tr key={check.name}>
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
                ))}
              </tbody>
            </table>
          )}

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
      </div>

      <section className="card">
        <h2>Top routes, last hour</h2>
        {topRoutes.length === 0 ? (
          <p className="muted">No request data in the last hour. A server only sends it when it sees request events.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th scope="col">Route</th>
                <th scope="col" className="num">
                  Requests
                </th>
                <th scope="col" className="num">
                  Errors
                </th>
                <th scope="col" className="num">
                  Worst p95
                </th>
              </tr>
            </thead>
            <tbody>
              {topRoutes.map((route) => (
                <tr key={route.route}>
                  <td className="mono">{route.route}</td>
                  <td className="num">{count(route.count)}</td>
                  <td className={`num${route.errorCount > 0 ? ' has-errors' : ''}`}>{count(route.errorCount)}</td>
                  <td className="num">{millis(route.p95Ms)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card">
        <h2>Recent errors</h2>
        {errorGroups.length === 0 ? (
          <p className="muted">No errors within retention.</p>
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
                    <Link to={`/errors?open=${group.id}`}>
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
    </>
  )
}
