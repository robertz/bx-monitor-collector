import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useServers } from '../api/hooks'
import type { Server } from '../api/types'
import HeapBar from '../components/HeapBar'
import StatusPill from '../components/StatusPill'
import { useCollectorNow } from '../lib/clock'
import { ago, count, duration, millis, percent, plural } from '../lib/format'

/** Trouble first: lost, then stale, then online, with stopped last. */
const ORDER = { lost: 0, stale: 1, online: 2, stopped: 3 } as const
const REPORTED = { down: 0, degraded: 1, ok: 2 } as const

const SORTS = {
  status: {
    label: 'Status',
    compare: (a: Server, b: Server) => ORDER[a.state] - ORDER[b.state] || REPORTED[a.reportedStatus ?? 'ok'] - REPORTED[b.reportedStatus ?? 'ok'],
  },
  name: { label: 'Name', compare: () => 0 },
  errors: { label: 'Errors, 24 h', compare: (a: Server, b: Server) => b.errors24h - a.errors24h },
  heap: { label: 'Heap used', compare: (a: Server, b: Server) => heapFraction(b) - heapFraction(a) },
  seen: { label: 'Last seen', compare: (a: Server, b: Server) => b.lastSeenAt - a.lastSeenAt },
} as const
type SortName = keyof typeof SORTS

const VIEW_KEY = 'bxmonitor.serversView'

function storedView(): string | null {
  try {
    return localStorage.getItem(VIEW_KEY)
  } catch {
    return null
  }
}

function heapFraction(server: Server): number {
  const { heapUsed, heapMax } = server.latest
  return heapUsed !== undefined && heapMax ? heapUsed / heapMax : -1
}

function isTalking(server: Server): boolean {
  return server.state === 'online' || server.state === 'stale'
}

/** Still counting for a server that's talking; for one that isn't, what it last reported. */
function uptimeOf(server: Server, now: number): number | undefined {
  if (server.uptimeSec === undefined || server.lastHeartbeatAt === undefined) return undefined
  return isTalking(server) ? server.uptimeSec + (now - server.lastHeartbeatAt) / 1000 : server.uptimeSec
}

export default function ServersPage() {
  const servers = useServers()
  const now = useCollectorNow(servers.data?.now, servers.dataUpdatedAt)
  const [params, setParams] = useSearchParams()
  const [view, setView] = useState<'cards' | 'table'>(() => (storedView() === 'table' ? 'table' : 'cards'))
  const environment = params.get('env') ?? ''
  const tag = params.get('tag') ?? ''
  const search = params.get('q') ?? ''
  const sort: SortName = Object.hasOwn(SORTS, params.get('sort') ?? '') ? (params.get('sort') as SortName) : 'status'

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
  const needle = search.trim().toLowerCase()
  const shown = all
    .filter(
      (s) =>
        (!environment || s.environment === environment) &&
        (!tag || s.tags.includes(tag)) &&
        (!needle || s.name.toLowerCase().includes(needle) || s.host.toLowerCase().includes(needle)),
    )
    .sort((a, b) => SORTS[sort].compare(a, b) || a.name.localeCompare(b.name))
  const tally = (state: Server['state']) => all.filter((s) => s.state === state).length

  function setFilter(key: 'env' | 'tag' | 'q' | 'sort', value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  function choose(next: 'cards' | 'table') {
    try {
      localStorage.setItem(VIEW_KEY, next)
    } catch {
      // storage is blocked for this site: the choice lasts until the page is left
    }
    setView(next)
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
        <input
          type="search"
          className="search"
          placeholder="Search by name or host"
          aria-label="Search servers by name or host"
          value={search}
          onChange={(e) => setFilter('q', e.target.value)}
        />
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
        <label>
          Sort
          <select value={sort} onChange={(e) => setFilter('sort', e.target.value === 'status' ? '' : e.target.value)}>
            {Object.entries(SORTS).map(([name, { label }]) => (
              <option key={name} value={name}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className="segmented" role="group" aria-label="Layout">
          <button type="button" aria-pressed={view === 'cards'} onClick={() => choose('cards')}>
            Cards
          </button>
          <button type="button" aria-pressed={view === 'table'} onClick={() => choose('table')}>
            Table
          </button>
        </div>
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
      ) : view === 'cards' ? (
        <ul className="grid">
          {shown.map((server) => (
            <li key={server.id}>
              <ServerCard server={server} now={now} />
            </li>
          ))}
        </ul>
      ) : (
        <ServerTable servers={shown} now={now} />
      )}
    </>
  )
}

function ErrorsLink({ server }: { server: Server }) {
  if (server.errors24h === 0) return <>0</>
  const dropped = server.droppedErrors24h
  const listed = server.errors24h - dropped
  // the agent counts the errors it had no room to send; there is nothing to list for those
  const droppedNote = dropped > 0 ? `${plural(dropped, 'error')} dropped by the agent before sending` : ''
  if (listed <= 0) {
    return (
      <span className="has-errors" title={`${droppedNote}: counted, but there is nothing to show for them`}>
        {count(server.errors24h)}
      </span>
    )
  }
  return (
    <Link
      className="has-errors"
      to={`/errors?server=${server.id}&window=24h&state=all`}
      title={`See this server’s errors from the last 24 hours${droppedNote ? ` (not listed: ${droppedNote})` : ''}`}
    >
      {count(server.errors24h)}
    </Link>
  )
}

function ServerCard({ server, now }: { server: Server; now: number }) {
  const talking = isTalking(server)
  const uptime = uptimeOf(server, now)
  return (
    <article className={`card server-card state-${server.state}`}>
      <div className="server-card-head">
        <h2>
          <Link className="card-link" to={`/servers/${server.id}`}>
            {server.name}
          </Link>
        </h2>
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
      <HeapBar used={server.latest.heapUsed} max={server.latest.heapMax} last={!talking} />
      <dl className="facts">
        <div>
          <dt>Last seen</dt>
          <dd>{ago(now - server.lastSeenAt)}</dd>
        </div>
        <div>
          <dt>{talking ? 'Uptime' : 'Uptime, last'}</dt>
          <dd>{uptime === undefined ? '—' : duration(uptime)}</dd>
        </div>
        <div>
          <dt>Errors, 24 h</dt>
          <dd>
            <ErrorsLink server={server} />
          </dd>
        </div>
      </dl>
    </article>
  )
}

function ServerTable({ servers, now }: { servers: Server[]; now: number }) {
  return (
    <div className="card table-card">
      <table className="server-table">
        <thead>
          <tr>
            <th scope="col">Server</th>
            <th scope="col">Status</th>
            <th scope="col">Environment</th>
            <th scope="col" className="num">
              Heap
            </th>
            <th scope="col" className="num">
              CPU
            </th>
            <th scope="col" className="num">
              p95
            </th>
            <th scope="col">Last seen</th>
            <th scope="col" className="num">
              Uptime
            </th>
            <th scope="col" className="num">
              Errors, 24 h
            </th>
          </tr>
        </thead>
        <tbody>
          {servers.map((server) => {
            const talking = isTalking(server)
            const heap = heapFraction(server)
            const uptime = uptimeOf(server, now)
            // numbers from a server that has gone quiet are what it last said: shown, but dimmed
            const dim = talking ? 'num' : 'num muted'
            return (
              <tr key={server.id}>
                <th scope="row">
                  <Link to={`/servers/${server.id}`}>{server.name}</Link>
                  {server.host && <span className="muted host"> {server.host}</span>}
                </th>
                <td>
                  <StatusPill state={server.state} reported={server.reportedStatus} />
                </td>
                <td>{server.environment || <span className="muted">—</span>}</td>
                <td className={dim}>{heap < 0 ? '—' : percent(heap)}</td>
                <td className={dim}>{server.latest.cpuLoad === undefined ? '—' : percent(server.latest.cpuLoad)}</td>
                <td className={dim}>{server.latest.p95Ms === undefined ? '—' : millis(server.latest.p95Ms)}</td>
                <td className="nowrap">{ago(now - server.lastSeenAt)}</td>
                <td className={dim}>{uptime === undefined ? '—' : duration(uptime)}</td>
                <td className="num">
                  <ErrorsLink server={server} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
