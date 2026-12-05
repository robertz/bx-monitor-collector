import type { CollectorState, ReportedStatus } from '../api/types'

const EXPLAIN: Record<CollectorState, string> = {
  online: 'Heartbeats are arriving',
  stale: 'A heartbeat is overdue (more than 2 intervals)',
  lost: 'No heartbeat for more than 5 intervals, and no shutdown notice',
  stopped: 'Shut down cleanly (it deregistered)',
}

/**
 * The collector's state, and beside it what the server said about itself
 * while it was still talking. A server that has gone quiet shows only the
 * state: its last "ok" says nothing about now.
 */
export default function StatusPill({ state, reported }: { state: CollectorState; reported?: ReportedStatus }) {
  const showReported = state === 'online' && reported !== undefined
  const tone = showReported && reported !== 'ok' ? reported : state
  return (
    <span className={`pill pill-${tone}${state === 'online' ? ' pill-live' : ''}`} title={EXPLAIN[state]}>
      <span className="pill-dot" aria-hidden="true" />
      {state}
      {showReported && <span className="pill-reported">{reported}</span>}
    </span>
  )
}
