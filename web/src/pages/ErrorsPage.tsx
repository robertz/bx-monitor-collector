import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useErrorGroup, useErrorGroups, useSetErrorState } from '../api/hooks'
import type { ErrorAction, ErrorFilters, ErrorGroup, ErrorList, ErrorState, ErrorWindow } from '../api/types'
import TrendBars from '../components/TrendBars'
import { useCollectorNow } from '../lib/clock'
import { ago, count, dateTime, plural } from '../lib/format'

const WINDOWS: { value: ErrorWindow; label: string }[] = [
  { value: '1h', label: 'Last hour' },
  { value: '24h', label: 'Last 24 hours' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'all', label: 'All kept' },
]
const WINDOW_WORDS: Record<ErrorWindow, string> = { '1h': 'in the last hour', '24h': 'in 24 h', '7d': 'in 7 days', '30d': 'in 30 days', all: 'kept' }
const STATES: { value: ErrorState; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'muted', label: 'Muted' },
  { value: 'all', label: 'All' },
]

/** The same error on one server or several: the groups that share a fingerprint. */
interface Entry {
  key: string
  members: ErrorGroup[]
  type: string
  message: string
  count: number
  rangeCount: number
  trend: number[]
  firstSeenAt: number
  lastSeenAt: number
}

function entryOf(members: ErrorGroup[]): Entry {
  const newest = members.reduce((a, b) => (b.lastSeenAt > a.lastSeenAt ? b : a))
  const bars = Math.max(0, ...members.map((m) => m.trend?.length ?? 0))
  return {
    key: members.length > 1 ? `fp:${newest.fingerprint}` : newest.id,
    members,
    type: newest.type,
    message: newest.message,
    count: members.reduce((sum, m) => sum + m.count, 0),
    rangeCount: members.reduce((sum, m) => sum + (m.rangeCount ?? 0), 0),
    trend: Array.from({ length: bars }, (_, i) => members.reduce((sum, m) => sum + (m.trend?.[i] ?? 0), 0)),
    firstSeenAt: Math.min(...members.map((m) => m.firstSeenAt)),
    lastSeenAt: newest.lastSeenAt,
  }
}

function entriesOf(groups: ErrorGroup[], combine: boolean): Entry[] {
  if (!combine) return groups.map((g) => entryOf([g]))
  const byFingerprint = new Map<string, ErrorGroup[]>()
  for (const group of groups) {
    byFingerprint.set(group.fingerprint, [...(byFingerprint.get(group.fingerprint) ?? []), group])
  }
  return [...byFingerprint.values()].map(entryOf).sort((a, b) => b.lastSeenAt - a.lastSeenAt)
}

export default function ErrorsPage() {
  const [params, setParams] = useSearchParams()
  const filters: ErrorFilters = {
    server: params.get('server') ?? '',
    environment: params.get('environment') ?? '',
    type: params.get('type') ?? '',
    q: params.get('q') ?? '',
    window: (WINDOWS.find((w) => w.value === params.get('window'))?.value ?? 'all') as ErrorWindow,
    state: (STATES.find((s) => s.value === params.get('state'))?.value ?? 'open') as ErrorState,
  }
  const combine = params.get('split') !== '1'
  const open = params.get('open') ?? ''

  const groups = useErrorGroups(filters)
  const now = useCollectorNow(groups.data?.now, groups.dataUpdatedAt)
  const change = useSetErrorState()

  function setParam(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  if (groups.isPending) {
    return <p className="page-note">Loading errors…</p>
  }
  if (groups.isError) {
    return (
      <p className="page-note" role="alert">
        Couldn’t load errors: {groups.error.message}
      </p>
    )
  }

  const entries = entriesOf(groups.data.groups, combine)
  const filtered = Boolean(filters.server || filters.environment || filters.type || filters.q || filters.window !== 'all')
  const total = entries.reduce((sum, e) => sum + (filters.window === 'all' ? e.count : e.rangeCount), 0)

  return (
    <>
      <div className="page-head">
        <h1>Errors</h1>
        <p className="tally">
          {plural(entries.length, 'error')}, {plural(total, 'occurrence')}
          {filters.window === 'all' ? ' kept' : ` ${WINDOW_WORDS[filters.window]}`}
        </p>
      </div>

      <Filters filters={filters} data={groups.data} combine={combine} setParam={setParam} />

      {change.isError && (
        <p className="form-error" role="alert">
          Couldn’t change that error: {change.error.message}
        </p>
      )}

      {entries.length === 0 ? (
        <p className="page-note">
          {filtered || filters.state !== 'open' ? 'No errors match these filters.' : 'No open errors within retention.'}{' '}
          {(filtered || filters.state !== 'open') && (
            <button type="button" className="button quiet" onClick={() => setParams({}, { replace: true })}>
              Clear filters
            </button>
          )}
        </p>
      ) : (
        <ul className="error-list">
          {entries.map((entry) => {
            const isOpen = entry.members.some((m) => m.id === open)
            return (
              <li key={entry.key} className="card error-group">
                <ErrorRow
                  entry={entry}
                  now={now}
                  list={groups.data}
                  seen={filters.window}
                  open={isOpen}
                  busy={change.isPending}
                  onToggle={() => setParam('open', isOpen ? '' : entry.members[0].id)}
                  onAction={(action) => change.mutate({ ids: entry.members.map((m) => m.id), action })}
                />
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}

interface FiltersProps {
  filters: ErrorFilters
  data: ErrorList
  combine: boolean
  setParam: (key: string, value: string) => void
}

function Filters({ filters, data, combine, setParam }: FiltersProps) {
  // typed text goes to the URL (and the collector) once typing pauses
  const [text, setText] = useState(filters.q)
  const [sent, setSent] = useState(filters.q)
  const [seenQuery, setSeenQuery] = useState(filters.q)
  if (seenQuery !== filters.q) {
    setSeenQuery(filters.q)
    // a query this input didn't send (a link, Clear filters, the back button) replaces what's typed;
    // its own coming back must not, or it would wipe what was typed since
    if (filters.q !== sent) {
      setText(filters.q)
      setSent(filters.q)
    }
  }
  useEffect(() => {
    const wanted = text.trim()
    if (wanted === filters.q) return
    const timer = setTimeout(() => {
      setSent(wanted)
      setParam('q', wanted)
    }, 300)
    return () => clearTimeout(timer)
  })

  return (
    <div className="filters">
      <input
        type="search"
        className="search"
        placeholder="Search messages and types"
        aria-label="Search error messages and types"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <label>
        Server
        <select value={filters.server} onChange={(e) => setParam('server', e.target.value)}>
          <option value="">All</option>
          {data.servers.map((server) => (
            <option key={server.id} value={server.id}>
              {server.name}
            </option>
          ))}
        </select>
      </label>
      {data.environments.length > 1 && (
        <label>
          Environment
          <select value={filters.environment} onChange={(e) => setParam('environment', e.target.value)}>
            <option value="">All</option>
            {data.environments.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
      )}
      <label>
        Type
        <select value={filters.type} onChange={(e) => setParam('type', e.target.value)}>
          <option value="">All</option>
          {data.types.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <label>
        Seen
        <select value={filters.window} onChange={(e) => setParam('window', e.target.value === 'all' ? '' : e.target.value)}>
          {WINDOWS.map((w) => (
            <option key={w.value} value={w.value}>
              {w.label}
            </option>
          ))}
        </select>
      </label>
      <div className="segmented" role="group" aria-label="Which errors to show">
        {STATES.map((s) => (
          <button key={s.value} type="button" aria-pressed={filters.state === s.value} onClick={() => setParam('state', s.value === 'open' ? '' : s.value)}>
            {s.label}
          </button>
        ))}
      </div>
      <label className="check">
        <input type="checkbox" checked={combine} onChange={(e) => setParam('split', e.target.checked ? '' : '1')} />
        Combine across servers
      </label>
    </div>
  )
}

interface RowProps {
  entry: Entry
  now: number
  list: ErrorList
  seen: ErrorWindow
  open: boolean
  busy: boolean
  onToggle: () => void
  onAction: (action: ErrorAction) => void
}

function ErrorRow({ entry, now, list, seen, open, busy, onToggle, onAction }: RowProps) {
  const panelId = `samples-${entry.members[0].id}`
  const muted = entry.members.every((m) => m.mutedAt !== undefined)
  const resolved = entry.members.every((m) => m.resolvedAt !== undefined)
  const environments = [...new Set(entry.members.map((m) => m.serverEnvironment).filter(Boolean))]
  return (
    <>
      <button type="button" className="error-summary" aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
        <span className="chevron" aria-hidden="true">
          {open ? '▾' : '▸'}
        </span>
        <span className="error-main">
          <span className="error-type">{entry.type || 'error'}</span>
          <span className="error-message">{entry.message}</span>
        </span>
        <span className="error-meta">
          {entry.trend.length > 0 && <TrendBars values={entry.trend} from={list.trend.from} barMs={list.trend.barMs} />}
          <span className="error-count">
            {seen === 'all' ? (
              <>
                <strong>{count(entry.count)}</strong> <span className="muted">kept</span>
              </>
            ) : (
              <>
                <strong>{count(entry.rangeCount)}</strong> <span className="muted">{WINDOW_WORDS[seen]}</span>
                {entry.count !== entry.rangeCount && <span className="muted"> · {count(entry.count)} kept</span>}
              </>
            )}
          </span>
          <span className="error-ago">{ago(now - entry.lastSeenAt)}</span>
        </span>
      </button>
      <div className="error-where">
        <span>
          on{' '}
          {entry.members.map((m, i) => (
            <span key={m.id}>
              {i > 0 && ', '}
              <Link to={`/servers/${m.serverId}`}>{m.serverName}</Link>
            </span>
          ))}
        </span>
        {environments.map((name) => (
          <span key={name} className="tag tag-env">
            {name}
          </span>
        ))}
        {muted && <span className="tag">muted</span>}
        {!muted && resolved && <span className="tag">resolved</span>}
        <span className="muted">first seen {dateTime(entry.firstSeenAt)}</span>
        <span className="error-actions">
          {muted ? (
            <button type="button" className="button quiet" disabled={busy} onClick={() => onAction('unmute')}>
              Unmute
            </button>
          ) : (
            <>
              <button
                type="button"
                className="button quiet"
                disabled={busy}
                title={resolved ? 'Put it back in the open list' : 'Hide it until it happens again'}
                onClick={() => onAction(resolved ? 'reopen' : 'resolve')}
              >
                {resolved ? 'Reopen' : 'Resolve'}
              </button>
              <button type="button" className="button quiet" disabled={busy} title="Hide it even if it keeps happening" onClick={() => onAction('mute')}>
                Mute
              </button>
            </>
          )}
        </span>
      </div>
      {open && (
        <div id={panelId} className="samples">
          {entry.members.map((m) => (
            <Samples key={m.id} group={m} titled={entry.members.length > 1} />
          ))}
        </div>
      )}
    </>
  )
}

function Samples({ group, titled }: { group: ErrorGroup; titled: boolean }) {
  const detail = useErrorGroup(group.id)
  const heading = titled && (
    <h3 className="samples-server">
      <Link to={`/servers/${group.serverId}`}>{group.serverName}</Link> <span className="muted">{plural(group.count, 'occurrence')} kept</span>
    </h3>
  )
  if (detail.isPending) {
    return (
      <section>
        {heading}
        <p className="muted">Loading samples…</p>
      </section>
    )
  }
  if (detail.isError) {
    return (
      <section>
        {heading}
        <p role="alert">Couldn’t load samples: {detail.error.message}</p>
      </section>
    )
  }
  const samples = detail.data.samples
  return (
    <section className="samples-of">
      {heading}
      {samples.length === 0 && <p className="muted">The samples for this error are past retention; the count remains.</p>}
      {samples.length > 0 && (
        <p className="muted">
          The newest {samples.length} of {plural(detail.data.count, 'occurrence')}.
        </p>
      )}
      {samples.map((sample) => {
        const context = Object.entries(sample.context)
        // a trace usually opens with the message: don't say it twice
        const repeated = sample.stackTrace.split('\n', 1)[0].includes(sample.message)
        return (
          <article key={sample.id} className="sample">
            <h3>{dateTime(sample.occurredAt)}</h3>
            {!repeated && <p>{sample.message}</p>}
            {sample.detail && <p className="muted">{sample.detail}</p>}
            {context.length > 0 && (
              <dl className="kv context">
                {context.map(([key, value]) => (
                  <div key={key}>
                    <dt>{key}</dt>
                    <dd className="mono">{typeof value === 'string' ? value : JSON.stringify(value)}</dd>
                  </div>
                ))}
              </dl>
            )}
            {sample.stackTrace ? (
              <div className="trace">
                <CopyButton text={sample.stackTrace} />
                <pre tabIndex={0}>{sample.stackTrace}</pre>
              </div>
            ) : (
              <p className="muted">No stack trace.</p>
            )}
          </article>
        )
      })}
    </section>
  )
}

function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  useEffect(() => {
    if (state === 'idle') return
    const timer = setTimeout(() => setState('idle'), 2000)
    return () => clearTimeout(timer)
  }, [state])
  return (
    <button type="button" className="button quiet copy" onClick={() => copyText(text).then((ok) => setState(ok ? 'copied' : 'failed'))}>
      <span aria-live="polite">{state === 'copied' ? 'Copied' : state === 'failed' ? 'Couldn’t copy' : 'Copy'}</span>
    </button>
  )
}

/** navigator.clipboard exists only on HTTPS and localhost; a collector on a LAN is often neither. */
async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // refused (permissions, an unfocused document): try the old way
    }
  }
  const holder = document.createElement('textarea')
  holder.value = text
  holder.setAttribute('readonly', '')
  holder.style.position = 'fixed'
  holder.style.opacity = '0'
  document.body.appendChild(holder)
  holder.select()
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    holder.remove()
  }
}
