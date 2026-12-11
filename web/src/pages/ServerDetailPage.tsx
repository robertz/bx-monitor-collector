import { Fragment, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { useDiagnoseServer, useJudgeFinding, useRemoveServer, useRequestThreadDump, useServer, useSession, useThreadDump } from '../api/hooks'
import type { FindingVerdict, RangeName, RouteStats, Server, ServerDiagnosis, ThreadDumpStatus, ThreadStates } from '../api/types'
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

const REASONS = { asked: '', deploy: ' It ran by itself after a deploy.', alert: ' It ran by itself when an alert went out.' } as const

/** One diagnosis's findings. With `onJudge`, each can be marked wrong or fixed, which the next diagnosis is told. */
function Findings({
  diagnosis,
  onJudge,
  judging,
}: {
  diagnosis: ServerDiagnosis
  onJudge?: (index: number, verdict: FindingVerdict | '') => void
  judging?: boolean
}) {
  if (diagnosis.findings.length === 0) return <p className="muted">Nothing to fix that the numbers show.</p>
  return (
    <ol className="findings">
      {diagnosis.findings.map((finding, index) => (
        <li key={index} className={finding.verdict ? `is-${finding.verdict}` : undefined}>
          <h3>{finding.issue}</h3>
          <p className="muted">{finding.evidence}</p>
          <p>
            <span className="finding-fix">Fix</span> {finding.fix}
          </p>
          {onJudge ? (
            <p className="finding-verdict">
              {(['wrong', 'fixed'] as const).map((verdict) => (
                <button
                  key={verdict}
                  type="button"
                  className="button quiet small"
                  aria-pressed={finding.verdict === verdict}
                  disabled={judging}
                  title={
                    verdict === 'wrong'
                      ? 'The model got this one wrong. It is told next time.'
                      : 'This has been dealt with. The model says so if it comes back.'
                  }
                  onClick={() => onJudge(index + 1, finding.verdict === verdict ? '' : verdict)}
                >
                  {verdict === 'wrong' ? 'Wrong' : 'Fixed'}
                </button>
              ))}
            </p>
          ) : (
            finding.verdict && <p className="muted">Marked {finding.verdict}.</p>
          )}
        </li>
      ))}
    </ol>
  )
}

/** What a model makes of this server's numbers, when one is set up or left a diagnosis earlier. Its words are shown as text, never as markup. */
function Diagnosis({
  serverId,
  diagnosis,
  earlier,
  running,
  failure,
}: {
  serverId: string
  diagnosis?: ServerDiagnosis
  earlier: ServerDiagnosis[]
  running: boolean
  failure?: string
}) {
  const canAsk = useSession().data?.ai === true
  const diagnose = useDiagnoseServer(serverId)
  const judge = useJudgeFinding(serverId)
  if (!diagnosis && !canAsk && !running) return null
  // the collector does the work after answering the click, so "busy" is what it says, not how long the click took
  const busy = running || diagnose.isPending
  const problem = diagnose.isError ? diagnose.error.message : judge.isError ? judge.error.message : failure
  return (
    <section className="card diagnosis">
      <div className="card-head">
        <h2>Diagnosis</h2>
        {canAsk && (
          <button type="button" className="button quiet" disabled={busy} onClick={() => diagnose.mutate()}>
            {busy ? 'Looking it over…' : diagnosis ? 'Diagnose again' : 'Diagnose'}
          </button>
        )}
      </div>
      {!diagnosis && !busy && !problem && <p className="muted">A model reads these numbers and says what looks wrong and what to do about it.</p>}
      {busy && (
        <p className="muted" role="status">
          Looking it over. This page fills in when the answer is back; you don’t have to wait here. It can take a couple of minutes when the model asks the
          server for more.
        </p>
      )}
      {problem && !busy && (
        <p className="form-error" role="alert">
          {problem}
        </p>
      )}
      {diagnosis && (
        <>
          <p className="diagnosis-overview">{diagnosis.overview}</p>
          <Findings diagnosis={diagnosis} judging={judge.isPending} onJudge={(index, verdict) => judge.mutate({ diagnosisId: diagnosis.id, index, verdict })} />
          {diagnosis.unknowns.length > 0 && (
            <div className="diagnosis-unknowns">
              <h3>Can’t tell from these numbers</h3>
              <ul>
                {diagnosis.unknowns.map((unknown, index) => (
                  <li key={index}>{unknown}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="muted explanation-source">
            A guess from <span className="mono">{diagnosis.model}</span>, {dateTime(diagnosis.createdAt)}.{REASONS[diagnosis.reason] ?? ''} Check it against the
            numbers below.
          </p>
        </>
      )}
      {earlier.length > 0 && (
        <details className="diagnosis-earlier">
          <summary>{earlier.length === 1 ? '1 earlier diagnosis' : `${earlier.length} earlier diagnoses`}</summary>
          {earlier.map((past) => (
            <div key={past.id} className="diagnosis-past">
              <p className="muted">
                {dateTime(past.createdAt)}
                {past.reason === 'asked' ? '' : `, after ${past.reason === 'deploy' ? 'a deploy' : 'an alert'}`}
              </p>
              <p>{past.overview}</p>
              <Findings diagnosis={past} />
            </div>
          ))}
        </details>
      )}
    </section>
  )
}

/** Every thread's stack, asked of the server's agent: it comes with the heartbeat after next, and its text is fetched when opened. */
function ThreadDump({ serverId, status, canAsk }: { serverId: string; status?: ThreadDumpStatus; canAsk: boolean }) {
  const [open, setOpen] = useState(false)
  const ask = useRequestThreadDump(serverId)
  const dump = useThreadDump(serverId, status?.takenAt, open)
  if (!canAsk && !status?.takenAt) return null
  const waiting = status?.waiting === true || ask.isPending
  return (
    <div className="thread-dump">
      {canAsk && (
        <p>
          <button type="button" className="button quiet small" disabled={waiting} onClick={() => ask.mutate()}>
            {waiting ? 'Waiting for the dump…' : status?.takenAt ? 'Take another thread dump' : 'Take a thread dump'}
          </button>
        </p>
      )}
      {waiting && (
        <p className="muted" role="status">
          Asked. It comes with the heartbeat after next.
        </p>
      )}
      {ask.isError && (
        <p className="form-error" role="alert">
          {ask.error.message}
        </p>
      )}
      {status && !status.waiting && status.takenAt === undefined && !ask.isPending && (
        <p className="muted">The server sent none. Its bx-monitor may have thread dumps turned off (allowThreadDump).</p>
      )}
      {status?.takenAt !== undefined && (
        <details onToggle={(event) => setOpen(event.currentTarget.open)}>
          <summary>
            Thread dump from {dateTime(status.takenAt)}
            {status.threadCount !== undefined ? `, ${plural(status.threadCount, 'thread')}` : ''}
            {status.truncated ? ', cut short' : ''}
          </summary>
          {dump.isPending && open && <p className="muted">Loading…</p>}
          {dump.isError && (
            <p className="form-error" role="alert">
              {dump.error.message}
            </p>
          )}
          {dump.data && <pre className="thread-dump-text">{dump.data.text}</pre>}
        </details>
      )}
    </div>
  )
}

const threadRows: [keyof ThreadStates, string][] = [
  ['runnable', 'Runnable'],
  ['blocked', 'Blocked'],
  ['waiting', 'Waiting'],
  ['timedWaiting', 'Timed waiting'],
  ['deadlocked', 'Deadlocked'],
  ['daemon', 'Daemon'],
  ['peak', 'Peak since start'],
]

const figure = (value: number | undefined) => (value === undefined ? '—' : count(value))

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
  const outbound = detail.data.outbound
  const tasks = detail.data.tasks ?? []
  const { logs, threads, machine } = detail.data
  const connectionPools = detail.data.connectionPools ?? []
  const configDiffers = detail.data.configDiffers ?? []
  const failedQueries = database?.failed ?? []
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
  const has = (
    key:
      | 'gcTimeMs'
      | 'inFlight'
      | 'queryCount'
      | 'queryMs'
      | 'httpCount'
      | 'httpMs'
      | 'status4xx'
      | 'status5xx'
      | 'queryErrorCount'
      | 'logWarnCount'
      | 'logErrorCount',
  ) => series.some((p) => p[key] !== undefined)
  const routesHaveDb = topRoutes.some((r) => r.dbMs !== undefined)
  const routesHaveStatus = topRoutes.some((r) => r.status4xx !== undefined || r.status5xx !== undefined)
  const datasourcesHaveErrors = (database?.datasources ?? []).some((d) => d.errorCount !== undefined)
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

      <Diagnosis
        serverId={server.id}
        diagnosis={detail.data.diagnosis}
        earlier={detail.data.earlierDiagnoses ?? []}
        running={detail.data.diagnosing === true}
        failure={detail.data.diagnosisError}
      />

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
          {has('queryErrorCount') && (
            <Sparkline
              label={`Failed queries per ${bucketLabel}`}
              points={series.map((p) => ({ at: p.at, value: p.queryErrorCount }))}
              {...span}
              format={count}
              bars={{ bucketMs, tone: 'bad' }}
            />
          )}
          {has('status4xx') && (
            <Sparkline
              label={`4xx per ${bucketLabel}`}
              points={series.map((p) => ({ at: p.at, value: p.status4xx }))}
              {...span}
              format={count}
              bars={{ bucketMs }}
            />
          )}
          {has('status5xx') && (
            <Sparkline
              label={`5xx per ${bucketLabel}`}
              points={series.map((p) => ({ at: p.at, value: p.status5xx }))}
              {...span}
              format={count}
              bars={{ bucketMs, tone: 'bad' }}
            />
          )}
          {has('httpCount') && (
            <Sparkline
              label={`Outbound calls per ${bucketLabel}`}
              points={series.map((p) => ({ at: p.at, value: p.httpCount }))}
              {...span}
              format={count}
              bars={{ bucketMs, failed: series.map((p) => ({ at: p.at, value: p.httpErrorCount })) }}
            />
          )}
          {has('httpMs') && (
            <Sparkline
              label={`Outbound call time per ${bucketLabel}`}
              points={series.map((p) => ({ at: p.at, value: p.httpMs }))}
              {...span}
              format={millis}
              bars={{ bucketMs }}
            />
          )}
          {has('logWarnCount') && (
            <Sparkline
              label={`Warnings logged per ${bucketLabel}`}
              points={series.map((p) => ({ at: p.at, value: p.logWarnCount }))}
              {...span}
              format={count}
              bars={{ bucketMs }}
            />
          )}
          {has('logErrorCount') && (
            <Sparkline
              label={`Errors logged per ${bucketLabel}`}
              points={series.map((p) => ({ at: p.at, value: p.logErrorCount }))}
              {...span}
              format={count}
              bars={{ bucketMs, tone: 'bad' }}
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
          {server.fingerprint && (
            <div>
              <dt>Configuration</dt>
              <dd title="A hash of the runtime's configuration. Two servers with the same hash are configured the same; nothing can be read back from it.">
                <span className="mono">{server.fingerprint.config}</span>
                {server.fingerprint.timezone ? <span className="muted"> {server.fingerprint.timezone}</span> : null}
              </dd>
            </div>
          )}
        </dl>
        {configDiffers.length > 0 && (
          <ul className="config-differs">
            {configDiffers.map((other) => (
              <li key={other.id}>
                <Link to={`/servers/${other.id}`}>{other.host || 'Another server'}</Link> is configured differently
                {other.sections.length > 0 || other.jvmArgs || other.timezone !== undefined ? ': ' : '.'}
                <span className="mono">
                  {[
                    ...other.sections,
                    ...(other.jvmArgs ? ['JVM arguments'] : []),
                    ...(other.timezone !== undefined ? [`timezone ${other.timezone || 'not sent'}`] : []),
                  ].join(', ')}
                </span>
              </li>
            ))}
          </ul>
        )}

        {threads && (
          <>
            <h2 className="spaced">Threads</h2>
            <dl className="kv kv-wide">
              {threadRows.map(([key, label]) =>
                threads[key] === undefined ? null : (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd className={(key === 'deadlocked' || key === 'blocked') && threads[key] ? 'has-errors' : undefined}>{count(threads[key] ?? 0)}</dd>
                  </div>
                ),
              )}
            </dl>
            <ThreadDump serverId={server.id} status={detail.data.threadDump} canAsk={detail.data.canThreadDump === true} />
          </>
        )}

        {machine && (
          <>
            <h2 className="spaced">Machine</h2>
            <dl className="kv kv-wide">
              {machine.cpuCount !== undefined && (
                <div>
                  <dt>Processors</dt>
                  <dd>{count(machine.cpuCount)}</dd>
                </div>
              )}
              {machine.loadAverage !== undefined && (
                <div>
                  <dt>Load average</dt>
                  <dd className={machine.cpuCount && machine.loadAverage > machine.cpuCount ? 'has-errors' : undefined}>{machine.loadAverage.toFixed(2)}</dd>
                </div>
              )}
              {machine.systemCpuLoad !== undefined && (
                <div>
                  <dt>CPU, whole machine</dt>
                  <dd>{percent(machine.systemCpuLoad)}</dd>
                </div>
              )}
              {machine.memoryTotalBytes ? (
                <div>
                  <dt>Memory</dt>
                  <dd>
                    {machine.memoryFreeBytes === undefined
                      ? bytes(machine.memoryTotalBytes)
                      : `${bytes(machine.memoryFreeBytes)} free of ${bytes(machine.memoryTotalBytes)}`}
                  </dd>
                </div>
              ) : null}
              {machine.openFiles !== undefined && (
                <div>
                  <dt>Open files</dt>
                  <dd className={machine.maxFiles && machine.openFiles / machine.maxFiles >= 0.8 ? 'has-errors' : undefined}>
                    {count(machine.openFiles)}
                    {machine.maxFiles ? (
                      <>
                        {' '}
                        of {count(machine.maxFiles)} <span className="muted">({percent(machine.openFiles / machine.maxFiles)})</span>
                      </>
                    ) : null}
                  </dd>
                </div>
              )}
              {machine.container?.memoryUsedBytes !== undefined && (
                <div>
                  <dt>Container memory</dt>
                  <dd>
                    {bytes(machine.container.memoryUsedBytes)}
                    {machine.container.memoryLimitBytes ? (
                      <>
                        {' '}
                        of {bytes(machine.container.memoryLimitBytes)}{' '}
                        <span className="muted">({percent(machine.container.memoryUsedBytes / machine.container.memoryLimitBytes)})</span>
                      </>
                    ) : (
                      <span className="muted"> no limit</span>
                    )}
                  </dd>
                </div>
              )}
            </dl>
          </>
        )}

        {connectionPools.length > 0 && (
          <>
            <h2 className="spaced">Connection pools</h2>
            <table>
              <thead>
                <tr>
                  <th scope="col">Datasource</th>
                  <th scope="col" className="num">
                    Active
                  </th>
                  <th scope="col" className="num">
                    Idle
                  </th>
                  <th scope="col" className="num" title="Threads waiting for a connection.">
                    Waiting
                  </th>
                  <th scope="col" className="num">
                    Maximum
                  </th>
                </tr>
              </thead>
              <tbody>
                {connectionPools.map((pool, i) => (
                  <tr key={`${pool.datasource}-${i}`}>
                    <td className="mono">{pool.datasource}</td>
                    <td className={pool.max && pool.active !== undefined && pool.active >= pool.max ? 'num has-errors' : 'num'}>{figure(pool.active)}</td>
                    <td className="num">{figure(pool.idle)}</td>
                    <td className={pool.waiting ? 'num has-errors' : 'num'}>{figure(pool.waiting)}</td>
                    <td className="num">{figure(pool.max)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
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
                  {routesHaveStatus && (
                    <>
                      <th scope="col" className="num">
                        4xx
                      </th>
                      <th scope="col" className="num">
                        5xx
                      </th>
                    </>
                  )}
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
                    {routesHaveStatus && (
                      <>
                        <td className="num">{count(route.status4xx ?? 0)}</td>
                        <td className={`num${route.status5xx ? ' has-errors' : ''}`}>{count(route.status5xx ?? 0)}</td>
                      </>
                    )}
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
            {database.errorCount !== undefined && (
              <div>
                <dt>Failed</dt>
                <dd className={database.errorCount ? 'has-errors' : undefined}>
                  {count(database.errorCount)}
                  {database.rollbacks ? <span className="muted"> ({plural(database.rollbacks, 'transaction')} rolled back)</span> : null}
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
                    {datasourcesHaveErrors && (
                      <th scope="col" className="num">
                        Failed
                      </th>
                    )}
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
                      {datasourcesHaveErrors && <td className={source.errorCount ? 'num has-errors' : 'num'}>{count(source.errorCount ?? 0)}</td>}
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

      {failedQueries.length > 0 && (
        <section className="card">
          <h2>Failed queries, last hour</h2>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Query</th>
                  <th scope="col">The database said</th>
                  <th scope="col">Datasource</th>
                  <th scope="col">Route</th>
                  <th scope="col">When</th>
                </tr>
              </thead>
              <tbody>
                {failedQueries.map((query, i) => (
                  <tr key={`${query.at}-${i}`}>
                    <td className="mono sql-cell">{query.sql || <span className="muted">not sent</span>}</td>
                    <td className="sql-cell">{query.message || <span className="muted">not sent</span>}</td>
                    <td className="mono">{query.datasource || <span className="muted">—</span>}</td>
                    <td className="mono route-cell">{query.route ? <RouteName route={query.route} /> : <span className="muted">—</span>}</td>
                    <td className="nowrap">{ago(now - query.at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {logs && (
        <section className="card">
          <h2>Logged, last hour</h2>
          <dl className="kv kv-wide">
            <div>
              <dt>Warnings</dt>
              <dd>{count(logs.warnCount ?? 0)}</dd>
            </div>
            <div>
              <dt>Errors</dt>
              <dd className={logs.errorCount ? 'has-errors' : undefined}>{count(logs.errorCount ?? 0)}</dd>
            </div>
          </dl>
          {logs.byLog.length > 0 && (
            <table>
              <thead>
                <tr>
                  <th scope="col">Log</th>
                  <th scope="col" className="num">
                    Warnings
                  </th>
                  <th scope="col" className="num">
                    Errors
                  </th>
                </tr>
              </thead>
              <tbody>
                {logs.byLog.map((log) => (
                  <tr key={log.name}>
                    <td className="mono">{log.name}</td>
                    <td className={log.warnCount ? 'num' : 'num'}>{count(log.warnCount)}</td>
                    <td className={log.errorCount ? 'num has-errors' : 'num'}>{count(log.errorCount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="muted">Counts only: the agent sends no log lines.</p>
        </section>
      )}

      {outbound && (
        <section className="card">
          <h2>Outbound HTTP, last hour</h2>
          <dl className="kv kv-wide">
            {outbound.count !== undefined && (
              <div>
                <dt>Calls</dt>
                <dd>
                  {count(outbound.count)}
                  {outbound.errorCount ? <span className="has-errors"> ({count(outbound.errorCount)} failed)</span> : null}
                </dd>
              </div>
            )}
            {outbound.totalMs !== undefined && (
              <div>
                <dt>Time in calls</dt>
                <dd>
                  {millis(outbound.totalMs)}
                  {outbound.count ? <span className="muted"> ({millis(outbound.totalMs / outbound.count)} a call)</span> : null}
                </dd>
              </div>
            )}
            {outbound.p95Ms !== undefined && (
              <div>
                <dt>p95, worst</dt>
                <dd title="95% of calls took this long or less, in the slowest heartbeat of the hour. The agent reports the upper edge of a timing bucket, not an exact time.">
                  ≤ {millis(outbound.p95Ms)}
                </dd>
              </div>
            )}
          </dl>

          {outbound.hosts.length > 0 && (
            <>
              <h2 className="spaced">Hosts</h2>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Host</th>
                    <th scope="col" className="num">
                      Calls
                    </th>
                    <th scope="col" className="num" title="Calls answered with a 5xx, or that got no answer.">
                      Failed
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
                  {outbound.hosts.map((host) => (
                    <tr key={host.name}>
                      <td className="mono">{host.name}</td>
                      <td className="num">{count(host.count)}</td>
                      <td className={host.errorCount ? 'num has-errors' : 'num'}>{count(host.errorCount)}</td>
                      <td className="num">{millis(host.totalMs)}</td>
                      <td className="num">{host.p95Ms ? `≤ ${millis(host.p95Ms)}` : <span className="muted">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {outbound.slowest.length > 0 && (
            <>
              <h2 className="spaced">Slowest calls</h2>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Call</th>
                      <th scope="col" className="num">
                        Status
                      </th>
                      <th scope="col" className="num">
                        Took
                      </th>
                      <th scope="col">Route</th>
                      <th scope="col">When</th>
                    </tr>
                  </thead>
                  <tbody>
                    {outbound.slowest.map((call, i) => (
                      <tr key={`${call.at}-${i}`}>
                        <td className="mono sql-cell">
                          {call.method ? `${call.method} ` : ''}
                          {call.host}
                          {call.path ?? ''}
                        </td>
                        <td className={call.status !== undefined && call.status >= 500 ? 'num has-errors' : 'num'}>
                          {call.status ?? <span className="muted">—</span>}
                        </td>
                        <td className="num">{millis(call.durationMs)}</td>
                        <td className="mono route-cell">{call.route ? <RouteName route={call.route} /> : <span className="muted">—</span>}</td>
                        <td className="nowrap">{ago(now - call.at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {tasks.length > 0 && (
        <section className="card">
          <h2>Scheduled tasks, last hour</h2>
          <table>
            <thead>
              <tr>
                <th scope="col">Task</th>
                <th scope="col" className="num">
                  Runs
                </th>
                <th scope="col" className="num" title="Runs that threw. Each is also reported as an error.">
                  Failed
                </th>
                <th scope="col" className="num">
                  Average
                </th>
                <th scope="col" className="num">
                  Longest
                </th>
                <th scope="col">Last run</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((task) => (
                <tr key={`${task.scheduler}/${task.name}`}>
                  <td className="mono">
                    {task.scheduler ? <span className="muted">{task.scheduler} / </span> : null}
                    {task.name}
                  </td>
                  <td className="num">{count(task.count)}</td>
                  <td className={task.errorCount ? 'num has-errors' : 'num'}>{count(task.errorCount)}</td>
                  <td className="num">{task.count ? millis(task.totalMs / task.count) : <span className="muted">—</span>}</td>
                  <td className="num">{millis(task.maxMs)}</td>
                  <td className="nowrap">{task.lastRunAt ? ago(now - task.lastRunAt) : <span className="muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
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
