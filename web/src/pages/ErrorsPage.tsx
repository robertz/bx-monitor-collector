import { Link, useSearchParams } from 'react-router-dom'
import { useErrorGroup, useErrorGroups } from '../api/hooks'
import type { ErrorGroup } from '../api/types'
import { useCollectorNow } from '../lib/clock'
import { ago, count, dateTime } from '../lib/format'

export default function ErrorsPage() {
  const groups = useErrorGroups()
  const now = useCollectorNow(groups.data?.now, groups.dataUpdatedAt)
  const [params, setParams] = useSearchParams()
  const open = params.get('open') ?? ''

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

  return (
    <>
      <div className="page-head">
        <h1>Errors</h1>
        <p className="tally">
          {groups.data.groups.length} group{groups.data.groups.length === 1 ? '' : 's'} across all servers, most recent first
        </p>
      </div>
      {groups.data.groups.length === 0 ? (
        <p className="page-note">No errors reported within retention.</p>
      ) : (
        <ul className="error-list">
          {groups.data.groups.map((group) => (
            <li key={group.id} className="card error-group">
              <ErrorGroupRow
                group={group}
                now={now}
                open={open === group.id}
                onToggle={() => setParams(open === group.id ? {} : { open: group.id }, { replace: true })}
              />
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function ErrorGroupRow({ group, now, open, onToggle }: { group: ErrorGroup; now: number; open: boolean; onToggle: () => void }) {
  const panelId = `samples-${group.id}`
  return (
    <>
      <button type="button" className="error-summary" aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
        <span className="chevron" aria-hidden="true">
          {open ? '▾' : '▸'}
        </span>
        <span className="error-main">
          <span className="error-type">{group.type || 'error'}</span>
          <span className="error-message">{group.message}</span>
        </span>
        <span className="error-meta">
          <span className="error-count">{count(group.count)}×</span>
          <span>{ago(now - group.lastSeenAt)}</span>
        </span>
      </button>
      <p className="error-where">
        on <Link to={`/servers/${group.serverId}`}>{group.serverName}</Link>
        {group.serverEnvironment && <span className="tag tag-env">{group.serverEnvironment}</span>}
        <span className="muted">first seen {dateTime(group.firstSeenAt)}</span>
      </p>
      {open && <Samples id={group.id} panelId={panelId} />}
    </>
  )
}

function Samples({ id, panelId }: { id: string; panelId: string }) {
  const detail = useErrorGroup(id, true)
  if (detail.isPending) {
    return (
      <p id={panelId} className="muted">
        Loading samples…
      </p>
    )
  }
  if (detail.isError) {
    return (
      <p id={panelId} role="alert">
        Couldn’t load samples: {detail.error.message}
      </p>
    )
  }
  const samples = detail.data.samples
  return (
    <div id={panelId} className="samples">
      {samples.length === 0 && <p className="muted">The samples for this group are past retention; the count remains.</p>}
      {samples.length > 0 && (
        <p className="muted">
          The newest {samples.length} of {count(detail.data.count)} occurrence{detail.data.count === 1 ? '' : 's'}.
        </p>
      )}
      {samples.map((sample) => {
        const context = Object.entries(sample.context)
        return (
          <article key={sample.id} className="sample">
            <h3>{dateTime(sample.occurredAt)}</h3>
            <p>{sample.message}</p>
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
            {sample.stackTrace ? <pre tabIndex={0}>{sample.stackTrace}</pre> : <p className="muted">No stack trace.</p>}
          </article>
        )
      })}
    </div>
  )
}
