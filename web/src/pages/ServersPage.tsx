import { Link, useSearchParams } from 'react-router-dom'
import { useServers } from '../api/hooks'
import type { Server } from '../api/types'
import HeapBar from '../components/HeapBar'
import StatusPill from '../components/StatusPill'
import { useCollectorNow } from '../lib/clock'
import { ago, count, duration } from '../lib/format'

/** Trouble first: lost, then stale, then online, with stopped last; by name within each. */
const ORDER = { lost: 0, stale: 1, online: 2, stopped: 3 } as const

export default function ServersPage() {
  const servers = useServers()
  const now = useCollectorNow(servers.data?.now, servers.dataUpdatedAt)
  const [params, setParams] = useSearchParams()
  const environment = params.get('env') ?? ''
  const tag = params.get('tag') ?? ''

  if (servers.isPending) {
    return <p className="page-note">Loading servers…</p>
  }
  if (servers.isError) {
    return (
      <p className="page-note" role="alert">
        Couldn’t load servers: {servers.error.message}
      </p>
    )
  }

  const all = servers.data.servers
  if (!all.length) {
    return (
      <section className="empty">
        <h1>No servers yet</h1>
        <p>
          A server appears here once it registers. Install the <code>bx-monitor</code> module on a BoxLang server and point it at this collector’s{' '}
          <code>/api/v1</code> with one of your API keys.
        </p>
        <p className="muted">
          To see the dashboard with sample data, run <code>boxlang scripts/fake-agent.bxs</code> from the collector’s server directory.
        </p>
      </section>
    )
  }

  const environments = [...new Set(all.map((s) => s.environment).filter(Boolean))].sort()
  const tags = [...new Set(all.flatMap((s) => s.tags))].sort()
  const shown = all
    .filter((s) => (!environment || s.environment === environment) && (!tag || s.tags.includes(tag)))
    .sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.name.localeCompare(b.name))
  const tally = (state: Server['state']) => all.filter((s) => s.state === state).length

  function setFilter(key: 'env' | 'tag', value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  return (
    <>
      <div className="page-head">
        <h1>Servers</h1>
        <p className="tally">
          {tally('online')} online · {tally('stale')} stale · {tally('lost')} lost · {tally('stopped')} stopped
        </p>
      </div>

      <div className="filters">
        <label>
          Environment
          <select value={environment} onChange={(e) => setFilter('env', e.target.value)}>
            <option value="">All</option>
            {environments.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {tags.length > 0 && (
          <div className="tag-filter" role="group" aria-label="Filter by tag">
            <span className="filter-label">Tag</span>
            {tags.map((name) => (
              <button
                key={name}
                type="button"
                className="tag tag-button"
                aria-pressed={tag === name}
                onClick={() => setFilter('tag', tag === name ? '' : name)}
              >
                {name}
              </button>
            ))}
          </div>
        )}
      </div>

      {shown.length === 0 ? (
        <p className="page-note">
          No servers match these filters.{' '}
          <button type="button" className="button quiet" onClick={() => setParams({}, { replace: true })}>
            Clear filters
          </button>
        </p>
      ) : (
        <ul className="grid">
          {shown.map((server) => (
            <li key={server.id}>
              <ServerCard server={server} now={now} />
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function ServerCard({ server, now }: { server: Server; now: number }) {
  const talking = server.state === 'online' || server.state === 'stale'
  const uptime =
    talking && server.uptimeSec !== undefined && server.lastHeartbeatAt !== undefined ? server.uptimeSec + (now - server.lastHeartbeatAt) / 1000 : undefined
  return (
    <Link to={`/servers/${server.id}`} className={`card server-card state-${server.state}`}>
      <div className="server-card-head">
        <h2>{server.name}</h2>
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
      <HeapBar used={talking ? server.latest.heapUsed : undefined} max={talking ? server.latest.heapMax : undefined} />
      <dl className="facts">
        <div>
          <dt>Last seen</dt>
          <dd>{ago(now - server.lastSeenAt)}</dd>
        </div>
        <div>
          <dt>Uptime</dt>
          <dd>{uptime === undefined ? '—' : duration(uptime)}</dd>
        </div>
        <div>
          <dt>Errors, 24 h</dt>
          <dd className={server.errors24h > 0 ? 'has-errors' : undefined}>{count(server.errors24h)}</dd>
        </div>
      </dl>
    </Link>
  )
}
