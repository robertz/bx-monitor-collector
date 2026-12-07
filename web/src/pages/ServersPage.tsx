import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useServers } from '../api/hooks'
import type { Server } from '../api/types'
import MiniTrend from '../components/MiniTrend'
import StatusPill from '../components/StatusPill'
import { useCollectorNow } from '../lib/clock'
import { ago, bytes, clockTime, count, duration, millis, percent, plural } from '../lib/format'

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

const STATES = ['online', 'stale', 'lost', 'stopped'] as const

/** The last hour of the two the collector sends, and the hour before it. */
function hours(values: number[] | undefined): { last: number[]; lastTotal: number; earlierTotal: number } {
  const all = values ?? []
  const half = Math.floor(all.length / 2)
  const sum = (list: number[]) => list.reduce((total, n) => total + n, 0)
  return { last: all.slice(half), lastTotal: sum(all.slice(half)), earlierTotal: sum(all.slice(0, half)) }
}

/** Errors worth a look now: ones not seen before today, or clearly more this hour than the hour before. */
function errorNote(server: Server): string {
  if (server.newErrors24h > 0) return `${count(server.newErrors24h)} new`
  const { lastTotal, earlierTotal } = hours(server.recent?.errors)
  return lastTotal > 0 && lastTotal > earlierTotal * 1.5 ? 'rising' : ''
}

const VIEW_KEY = 'bxmonitor.serversView'
const VIEWS = { cards: 'Cards', compact: 'Compact', table: 'Table' } as const
type ViewName = keyof typeof VIEWS

function storedView(): ViewName {
  try {
    const stored = localStorage.getItem(VIEW_KEY) ?? ''
    return Object.hasOwn(VIEWS, stored) ? (stored as ViewName) : 'cards'
  } catch {
    return 'cards'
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
  const [view, setView] = useState<ViewName>(storedView)
  const environment = params.get('env') ?? ''
  const tag = params.get('tag') ?? ''
  const search = params.get('q') ?? ''
  const state = STATES.find((name) => name === params.get('state')) ?? ''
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
  // counted over every server, not just those shown: a filter shouldn't make a card lose its host
  const named = new Map<string, number>()
  for (const s of all) named.set(s.name, (named.get(s.name) ?? 0) + 1)
  const needle = search.trim().toLowerCase()
  const shown = all
    .filter(
      (s) =>
        (!state || s.state === state) &&
        (!environment || s.environment === environment) &&
        (!tag || s.tags.includes(tag)) &&
        (!needle || s.name.toLowerCase().includes(needle) || s.host.toLowerCase().includes(needle)),
    )
    .sort((a, b) => SORTS[sort].compare(a, b) || a.name.localeCompare(b.name))
  const tally = (state: Server['state']) => all.filter((s) => s.state === state).length

  function setFilter(key: 'env' | 'tag' | 'q' | 'sort' | 'state', value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  function choose(next: ViewName) {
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
        <div className="tally tally-filter" role="group" aria-label="Filter by state">
          {STATES.map((name) => (
            <button
              key={name}
              type="button"
              className={`tally-button tally-${name}`}
              aria-pressed={state === name}
              disabled={tally(name) === 0 && state !== name}
              onClick={() => setFilter('state', state === name ? '' : name)}
            >
              <strong>{tally(name)}</strong> {name}
            </button>
          ))}
        </div>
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
          {(Object.keys(VIEWS) as ViewName[]).map((name) => (
            <button key={name} type="button" aria-pressed={view === name} onClick={() => choose(name)}>
              {VIEWS[name]}
            </button>
          ))}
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
      ) : view === 'table' ? (
        <ServerTable servers={shown} now={now} />
      ) : (
        <ul className={view === 'compact' ? 'grid grid-compact' : 'grid'}>
          {shown.map((server) => {
            const Card = view === 'compact' ? CompactCard : ServerCard
            return (
              <li key={server.id}>
                <Card server={server} now={now} showHost={(named.get(server.name) ?? 0) > 1} />
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}

function ErrorsLink({ server, bare = false }: { server: Server; bare?: boolean }) {
  if (server.errors24h === 0) return <>0</>
  const dropped = server.droppedErrors24h
  const listed = server.errors24h - dropped
  const note = errorNote(server)
  const tone = note ? 'has-errors' : 'some-errors'
  const badge = !bare && note && <span className="error-note">{note}</span>
  // the agent counts the errors it had no room to send; there is nothing to list for those
  const droppedNote = dropped > 0 ? `${plural(dropped, 'error')} dropped by the agent before sending` : ''
  if (listed <= 0) {
    return (
      <span className={tone} title={`${droppedNote}: counted, but there is nothing to show for them`}>
        {count(server.errors24h)}
        {badge}
      </span>
    )
  }
  return (
    <Link
      className={tone}
      to={`/errors?server=${server.id}&window=24h&state=all`}
      title={`See this server’s errors from the last 24 hours${droppedNote ? ` (not listed: ${droppedNote})` : ''}`}
    >
      {count(server.errors24h)}
      {badge}
    </Link>
  )
}

/** What stands where uptime would for a server that isn't talking: how long it has been gone. */
function Absence({ server, now }: { server: Server; now: number }) {
  if (server.state === 'stopped' && server.stoppedAt !== undefined) {
    return <>stopped {ago(now - server.stoppedAt)}</>
  }
  return <>down {duration((now - server.lastSeenAt) / 1000)}</>
}

/** What a card says across its width when the server isn't simply online. */
function absenceLine(server: Server, now: number): string {
  const quietFor = duration((now - server.lastSeenAt) / 1000)
  if (server.state === 'stale') return `Heartbeat overdue: nothing for ${quietFor}`
  if (server.state === 'lost') return `No heartbeat for ${quietFor}`
  if (server.state === 'stopped') {
    const when = server.stoppedAt === undefined ? '' : ` ${ago(now - server.stoppedAt)}`
    return `Shut down${when}${server.stopReason ? ` (${server.stopReason})` : ''}`
  }
  return ''
}

function inFlightTitle(server: Server): string {
  const { inFlightOldestMs, inFlightOldestRoute } = server.latest
  if (inFlightOldestMs === undefined) return 'Requests that had started and not ended at the last heartbeat'
  return `The oldest had been running ${duration(inFlightOldestMs / 1000)} at the last heartbeat${inFlightOldestRoute ? `: ${inFlightOldestRoute}` : ''}`
}

/** A server that says it is degraded or down is trouble even while its heartbeats arrive. */
function toneOf(server: Server): string {
  return server.state === 'online' && server.reportedStatus && server.reportedStatus !== 'ok' ? server.reportedStatus : server.state
}

function meterTone(fraction: number | undefined): string {
  if (fraction === undefined) return ''
  return fraction >= 0.9 ? ' strip-high' : fraction >= 0.75 ? ' strip-warm' : ''
}

/** Heap, CPU, p95 and the day's errors in one ruled row, each with a smaller line under it. */
function Strip({ server }: { server: Server }) {
  const { heapMax, cpuLoad, threadCount, p50Ms, p95Ms } = server.latest
  const heap = heapFraction(server)
  const note = errorNote(server)
  return (
    <dl className="stat-strip" aria-label={isTalking(server) ? 'Now' : 'When last reported'}>
      <div className={`strip-then${meterTone(heap < 0 ? undefined : heap)}`}>
        <dt>Heap</dt>
        <dd>
          <span className="strip-value">{heap < 0 ? '—' : percent(heap)}</span>
          <span className="strip-detail">{heapMax ? `of ${bytes(heapMax)}` : ' '}</span>
        </dd>
      </div>
      <div className={`strip-then${meterTone(cpuLoad)}`}>
        <dt>CPU</dt>
        <dd>
          <span className="strip-value">{cpuLoad === undefined ? '—' : percent(cpuLoad)}</span>
          <span className="strip-detail">{threadCount === undefined ? ' ' : plural(threadCount, 'thread')}</span>
        </dd>
      </div>
      <div className="strip-then">
        <dt>p95</dt>
        <dd>
          <span className="strip-value">{p95Ms === undefined ? '—' : millis(p95Ms)}</span>
          <span className="strip-detail">{p50Ms === undefined ? ' ' : `p50 ${millis(p50Ms)}`}</span>
        </dd>
      </div>
      <div>
        <dt>Errors</dt>
        <dd>
          <span className="strip-value">
            <ErrorsLink server={server} bare />
          </span>
          <span className={note ? 'strip-detail strip-note' : 'strip-detail'}>{note || '24 h'}</span>
        </dd>
      </div>
    </dl>
  )
}

function CardHead({ server, showHost }: { server: Server; showHost: boolean }) {
  return (
    <div className="server-card-head">
      <div className="server-card-title">
        <h2>
          <Link className="card-link" to={`/servers/${server.id}`}>
            {server.name}
          </Link>
        </h2>
        {showHost && server.host && <p className="card-host">{server.host}</p>}
      </div>
      <StatusPill state={server.state} reported={server.reportedStatus} />
    </div>
  )
}

function Meter({ label, fraction }: { label: string; fraction: number | undefined }) {
  const tone = fraction === undefined ? '' : fraction >= 0.9 ? ' tile-high' : fraction >= 0.75 ? ' tile-warm' : ''
  return (
    <>
      <dt>{label}</dt>
      <dd className={tone.trim() || undefined}>
        <span className="tile-bar" aria-hidden="true">
          {fraction !== undefined && <span style={{ width: `${Math.max(Math.min(fraction, 1) * 100, 2)}%` }} />}
        </span>
        <span className="tile-value">{fraction === undefined ? '—' : percent(fraction)}</span>
      </dd>
    </>
  )
}

/** The least a card can say: a dot, the name, one sentence and two meters, with colour only for trouble. */
function CompactCard({ server, now, showHost }: { server: Server; now: number; showHost: boolean }) {
  const heap = heapFraction(server)
  const { cpuLoad, p95Ms } = server.latest
  const requests = hours(server.recent?.requests)
  const absence = absenceLine(server, now)
  const note = errorNote(server)
  const unwell = server.reportedStatus && server.reportedStatus !== 'ok'
  return (
    <article className={`card server-card tile tone-${toneOf(server)}${isTalking(server) ? '' : ' is-quiet'}`}>
      <div className="tile-head">
        <span className="tile-dot" aria-hidden="true" />
        <h2>
          <Link className="card-link" to={`/servers/${server.id}`}>
            {server.name}
          </Link>
        </h2>
        {server.environment && <span className="tag tag-env">{server.environment}</span>}
      </div>
      {showHost && server.host && <p className="card-host">{server.host}</p>}
      <p className="tile-line">
        {absence || (
          <>
            <span className="tile-part">{unwell ? `Reports ${server.reportedStatus}` : 'Healthy'} ·</span>{' '}
            <span className="tile-part">
              <b>{count(requests.lastTotal)}</b> req/h ·
            </span>{' '}
            {p95Ms !== undefined && (
              <>
                <span className="tile-part">
                  p95 <b>{millis(p95Ms)}</b> ·
                </span>{' '}
              </>
            )}
            <span className="tile-part">
              <b>
                <ErrorsLink server={server} bare />
              </b>{' '}
              {server.errors24h === 1 ? 'error' : 'errors'} today
              {note && <span className="strip-note"> ({note})</span>}
            </span>
          </>
        )}
      </p>
      <dl className="tile-meters" aria-label={isTalking(server) ? 'Now' : 'When last reported'}>
        <Meter label="Heap" fraction={heap < 0 ? undefined : heap} />
        <Meter label="CPU" fraction={cpuLoad} />
      </dl>
    </article>
  )
}

function ServerCard({ server, now, showHost }: { server: Server; now: number; showHost: boolean }) {
  const talking = isTalking(server)
  const uptime = uptimeOf(server, now)
  const requests = hours(server.recent?.requests)
  const failed = hours(server.recent?.errors)
  const failedShare = requests.lastTotal > 0 ? failed.lastTotal / requests.lastTotal : 0
  const { inFlightCount } = server.latest
  const absence = absenceLine(server, now)
  return (
    <article className={`card server-card tone-${toneOf(server)}${talking ? '' : ' is-quiet'}`}>
      <CardHead server={server} showHost={showHost} />
      {(server.environment || server.tags.length > 0) && (
        <div className="tags">
          {server.environment && <span className="tag tag-env">{server.environment}</span>}
          {server.tags.map((name) => (
            <span key={name} className="tag">
              {name}
            </span>
          ))}
        </div>
      )}
      {absence && <p className="card-absence">{absence}</p>}
      <Strip server={server} />
      <div className="card-trend">
        <div className="card-trend-head">
          <span>
            Requests, last hour
            {server.state === 'online' && inFlightCount !== undefined && inFlightCount > 0 && (
              <span className="card-trend-few" title={inFlightTitle(server)}>
                {' '}
                · {count(inFlightCount)} in flight
              </span>
            )}
          </span>
          <span className="card-trend-total">
            {failed.lastTotal > 0 && (
              <span
                className={failedShare >= 0.01 ? 'card-trend-failed' : 'card-trend-few'}
                title={`${plural(failed.lastTotal, 'request')} failed in the last hour`}
              >
                {failedShare < 0.001 ? '<0.1%' : `${(failedShare * 100).toFixed(failedShare < 0.1 ? 1 : 0)}%`} failed
              </span>
            )}
            <strong>{count(requests.lastTotal)}</strong>
          </span>
        </div>
        <MiniTrend
          values={requests.last}
          errors={failed.last}
          label={`${plural(requests.lastTotal, 'request')} in the last hour, ${count(failed.lastTotal)} failed`}
          dim={!talking}
        />
      </div>
      <p className="card-foot">
        <span>
          {talking ? 'Up' : 'Ran for'} {uptime === undefined ? '—' : duration(uptime)}
        </span>
        <span>Seen {talking ? ago(now - server.lastSeenAt) : clockTime(server.lastSeenAt, now - server.lastSeenAt > 43_200_000)}</span>
      </p>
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
                <td className="nowrap">{server.environment || <span className="muted">—</span>}</td>
                <td className={dim}>{heap < 0 ? '—' : percent(heap)}</td>
                <td className={dim}>{server.latest.cpuLoad === undefined ? '—' : percent(server.latest.cpuLoad)}</td>
                <td className={dim}>{server.latest.p95Ms === undefined ? '—' : millis(server.latest.p95Ms)}</td>
                <td className="nowrap">{ago(now - server.lastSeenAt)}</td>
                <td className={dim}>{!talking ? <Absence server={server} now={now} /> : uptime === undefined ? '—' : duration(uptime)}</td>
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
