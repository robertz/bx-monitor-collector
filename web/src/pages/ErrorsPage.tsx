import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useErrorGroup, useErrorGroups, useExplainError, useSession, useSetErrorState } from '../api/hooks'
import ErrorType from '../components/ErrorType'
import type { ErrorAction, ErrorExplanation, ErrorFilters, ErrorGroup, ErrorList, ErrorSample, ErrorState, ErrorWindow } from '../api/types'
import CopyButton from '../components/CopyButton'
import TrendBars from '../components/TrendBars'
import { useCollectorNow } from '../lib/clock'
import { ago, count, dateTime, plural } from '../lib/format'

const WINDOWS: { value: ErrorWindow; label: string }[] = [
  { value: '1h', label: 'Last hour' },
  { value: '24h', label: 'Last 24 hours' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'all', label: 'Any time' },
]
const WINDOW_WORDS: Record<ErrorWindow, string> = { '1h': 'in the last hour', '24h': 'in 24 h', '7d': 'in 7 days', '30d': 'in 30 days', all: 'in total' }
const TOTAL_HINT = 'Every occurrence counted since this error was first seen'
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

  const linkedTo = useRef(open)
  const arrived = useRef(false)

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
  // a link to one error: bring it into view once, when the page first shows it
  const scrollToLinked = (node: HTMLLIElement | null) => {
    if (node && !arrived.current) {
      arrived.current = true
      if (linkedTo.current) node.scrollIntoView({ block: 'start' })
    }
  }
  const filtered = Boolean(filters.server || filters.environment || filters.type || filters.q || filters.window !== 'all')
  const total = entries.reduce((sum, e) => sum + (filters.window === 'all' ? e.count : e.rangeCount), 0)

  return (
    <>
      <div className="page-head">
        <h1>Errors</h1>
        <p className="tally">
          {plural(entries.length, 'error')}, {plural(total, 'occurrence')}
          {` ${WINDOW_WORDS[filters.window]}`}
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
              <li
                key={entry.key}
                className={`card toned error-group${entry.members.every((m) => m.mutedAt !== undefined || m.resolvedAt !== undefined) ? '' : ' tone-lost'}`}
                ref={isOpen ? scrollToLinked : undefined}
              >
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
          <ErrorType type={entry.type} />
          <span className="error-message">{entry.message}</span>
        </span>
        <span className="error-meta">
          {entry.trend.length > 0 && <TrendBars values={entry.trend} from={list.trend.from} barMs={list.trend.barMs} />}
          <span className="error-count">
            {seen === 'all' ? (
              <>
                <strong>{count(entry.count)}</strong> <span className="muted">in total</span>
              </>
            ) : (
              <>
                <strong>{count(entry.rangeCount)}</strong> <span className="muted">{WINDOW_WORDS[seen]}</span>
                {entry.count !== entry.rangeCount && (
                  <span className="muted" title={TOTAL_HINT}>
                    {' '}
                    · {count(entry.count)} in total
                  </span>
                )}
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
          <CopyButton text={`${window.location.origin}/errors?state=all&open=${entry.members[0].id}`} label="Copy link" />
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
      <Link to={`/servers/${group.serverId}`}>{group.serverName}</Link> <span className="muted">{plural(group.count, 'occurrence')}</span>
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
  const batches = batchesOf(samples)
  return (
    <section className="samples-of">
      {heading}
      <Explanation groupId={group.id} explanation={detail.data.explanation} running={detail.data.explaining === true} failure={detail.data.explanationError} />
      {samples.length === 0 && <p className="muted">The samples for this error are past retention; the count remains.</p>}
      {samples.length > 0 && (
        <p className="muted">
          {samples.length < detail.data.count
            ? `${plural(detail.data.count, 'occurrence')}. The newest ${samples.length} keep their stack trace and context:`
            : `${plural(detail.data.count, 'occurrence')}, each with its stack trace and context:`}
        </p>
      )}
      {batches.map((batch) => (
        <SampleBatch key={batch.samples[0].id} batch={batch} />
      ))}
    </section>
  )
}

/** What a model made of this error, when one is set up or left a note earlier. Its words are shown as text, never as markup. */
function Explanation({ groupId, explanation, running, failure }: { groupId: string; explanation?: ErrorExplanation; running: boolean; failure?: string }) {
  const canAsk = useSession().data?.ai === true
  const explain = useExplainError(groupId)
  if (!explanation && !canAsk && !running) return null
  const busy = running || explain.isPending
  const problem = explain.isError ? explain.error.message : failure
  return (
    <aside className="explanation" aria-label="Explanation">
      {explanation && (
        <>
          <dl>
            <div>
              <dt>What happened</dt>
              <dd>{explanation.summary}</dd>
            </div>
            <div>
              <dt>Likely cause</dt>
              <dd>{explanation.cause}</dd>
            </div>
            <div>
              <dt>Where to look first</dt>
              <dd>{explanation.nextStep}</dd>
            </div>
          </dl>
          <p className="muted explanation-source">
            A guess from <span className="mono">{explanation.model}</span>, {dateTime(explanation.createdAt)}. Check it against the trace.
          </p>
        </>
      )}
      {canAsk && (
        <button type="button" className="button quiet" disabled={busy} onClick={() => explain.mutate()}>
          {busy ? 'Explaining…' : explanation ? 'Explain again' : 'Explain this error'}
        </button>
      )}
      {busy && (
        <p className="muted" role="status">
          A model is reading the trace. You can leave this page; the answer will be here when it’s done.
        </p>
      )}
      {!busy && problem && (
        <p className="form-error" role="alert">
          {problem}
        </p>
      )}
    </aside>
  )
}

/** Samples that say the same thing: one trace, and under it when each happened and whatever differed. */
interface Batch {
  samples: ErrorSample[]
  /** Context every sample in the batch shares. */
  shared: [string, string][]
  /** Context keys whose value differs between them. */
  varying: string[]
}

function contextOf(sample: ErrorSample): Map<string, string> {
  const entries = Object.entries(sample.context).map(([key, value]): [string, string] => [key, typeof value === 'string' ? value : JSON.stringify(value)])
  const route = entries.find(([key]) => key === 'route')?.[1] ?? ''
  // "GET /api/search" already names the method
  return new Map(entries.filter(([key, value]) => !(key === 'method' && route.startsWith(`${value} `))))
}

function batchesOf(samples: ErrorSample[]): Batch[] {
  const bySame = new Map<string, ErrorSample[]>()
  for (const sample of samples) {
    const same = JSON.stringify([sample.message, sample.detail, sample.stackTrace])
    bySame.set(same, [...(bySame.get(same) ?? []), sample])
  }
  return [...bySame.values()].map((members) => {
    const contexts = members.map(contextOf)
    const keys = [...new Set(contexts.flatMap((c) => [...c.keys()]))]
    const isShared = (key: string) => contexts.every((c) => c.get(key) === contexts[0].get(key))
    return {
      samples: members,
      shared: keys.filter(isShared).map((key): [string, string] => [key, contexts[0].get(key) ?? '']),
      varying: keys.filter((key) => !isShared(key)),
    }
  })
}

function SampleBatch({ batch }: { batch: Batch }) {
  const [first] = batch.samples
  const many = batch.samples.length > 1
  // a trace usually opens with the message: don't say it twice
  const repeated = first.stackTrace.split('\n', 1)[0].includes(first.message)
  return (
    <article className="sample">
      <h3>{many ? `${batch.samples.length} identical occurrences, newest ${dateTime(first.occurredAt)}` : dateTime(first.occurredAt)}</h3>
      {!repeated && <p>{first.message}</p>}
      {first.detail && <p className="muted">{first.detail}</p>}
      {batch.shared.length > 0 && (
        <dl className="kv context">
          {batch.shared.map(([key, value]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd className="mono">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {first.stackTrace ? (
        <div className="trace">
          <CopyButton text={first.stackTrace} className="copy" />
          <pre tabIndex={0}>{first.stackTrace}</pre>
        </div>
      ) : (
        <p className="muted">No stack trace.</p>
      )}
      {many && batch.varying.length === 0 && (
        <p className="sample-times muted">
          <span>At</span>
          {batch.samples.map((sample) => (
            <time key={sample.id} dateTime={new Date(sample.occurredAt).toISOString()}>
              {dateTime(sample.occurredAt)}
            </time>
          ))}
        </p>
      )}
      {batch.varying.length > 0 && (
        <div className="sample-table">
          <table>
            <thead>
              <tr>
                <th scope="col">When</th>
                {batch.varying.map((key) => (
                  <th key={key} scope="col">
                    {key}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {batch.samples.map((sample) => {
                const context = contextOf(sample)
                return (
                  <tr key={sample.id}>
                    <td className="nowrap">{dateTime(sample.occurredAt)}</td>
                    {batch.varying.map((key) => (
                      <td key={key} className="mono">
                        {context.get(key) ?? <span className="muted">—</span>}
                      </td>
                    ))}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </article>
  )
}
