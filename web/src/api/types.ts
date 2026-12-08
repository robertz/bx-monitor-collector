export type CollectorState = 'online' | 'stale' | 'lost' | 'stopped'
export type ReportedStatus = 'ok' | 'degraded' | 'down'

export interface Session {
  authenticated: boolean
  user?: string
  csrfToken: string
}

export interface LatestNumbers {
  heapUsed?: number
  heapMax?: number
  nonHeapUsed?: number
  threadCount?: number
  cpuLoad?: number
  requestCount?: number
  requestErrorCount?: number
  p50Ms?: number
  p95Ms?: number
  /** Requests started and not ended when the heartbeat was built; only from an agent that reports them. */
  inFlightCount?: number
  inFlightOldestMs?: number
  inFlightOldestRoute?: string
}

/** Times are UTC epoch milliseconds, by the collector's clock. */
export interface Server {
  id: string
  agentId: string
  name: string
  environment: string
  tags: string[]
  host: string
  state: CollectorState
  reportedStatus?: ReportedStatus
  runtime: { boxlangVersion: string; javaVersion: string; os: string; runtimeType: string }
  modules: { name: string; version: string }[]
  agentVersion: string
  /** The application's version, from an agent that is told it. */
  appVersion?: string
  startedAt?: number
  registeredAt: number
  lastHeartbeatAt?: number
  lastSeenAt: number
  stoppedAt?: number
  stopReason?: string
  uptimeSec?: number
  heartbeatIntervalSec: number
  /** Errors reported in the last 24 hours, including those the agent dropped without sending. */
  errors24h: number
  droppedErrors24h: number
  /** Open errors first seen in the last 24 hours. */
  newErrors24h: number
  /** Requests and errors per bar over the span `ServerList.recent` gives, oldest first. */
  recent?: { requests: number[]; errors: number[] }
  latest: LatestNumbers
}

export interface ServerList {
  now: number
  recent: { from: number; barMs: number }
  servers: Server[]
}

export interface Check {
  name: string
  status: ReportedStatus
  latencyMs?: number
  detail?: string
}

export interface SeriesPoint {
  at: number
  heapUsed?: number
  heapMax?: number
  p95Ms?: number
  requestCount?: number
  cpuLoad?: number
  threadCount?: number
  nonHeapUsed?: number
  requestErrorCount?: number
  errors: number
  gcCount?: number
  gcTimeMs?: number
  /** The most requests in flight at any heartbeat of the point. */
  inFlight?: number
  queryCount?: number
  queryMs?: number
}

export type RangeName = '1h' | '6h' | '24h'

/** When a check was not ok: one point per bucket, with the worst status in it. */
export interface CheckTrouble {
  name: string
  points: { at: number; status: 'degraded' | 'down' }[]
}

export interface RouteStats {
  route: string
  count: number
  errorCount: number
  p95Ms: number
  /** Queries the route's requests ran and the time they took; only from an agent that sees queries. */
  dbCount?: number
  dbMs?: number
}

export interface MemoryPool {
  name: string
  usedBytes: number
  maxBytes?: number
}

/** When a server came back as another start or another version of its application. */
export interface Deploy {
  at: number
  appVersion: string
  agentVersion: string
}

export interface SlowRequest {
  route: string
  durationMs: number
  status?: number
  dbMs?: number
  dbCount?: number
  at: number
}

export interface DatasourceStats {
  name: string
  count: number
  totalMs: number
  p95Ms: number
}

export interface SlowQuery {
  sql?: string
  datasource: string
  durationMs: number
  route?: string
  at: number
}

/** The last hour's queries, from an agent that reports them. */
export interface DatabaseStats {
  count?: number
  totalMs?: number
  p95Ms?: number
  /** The part of them that requests ran. */
  requestCount?: number
  requestMs?: number
  datasources: DatasourceStats[]
  slowest: SlowQuery[]
}

export interface ErrorGroup {
  id: string
  serverId: string
  serverName: string
  serverEnvironment: string
  fingerprint: string
  type: string
  message: string
  count: number
  firstSeenAt: number
  lastSeenAt: number
  resolvedAt?: number
  mutedAt?: number
  /** Occurrences per bar across the window the list was asked for, and their sum. */
  trend?: number[]
  rangeCount?: number
}

export interface ErrorSample {
  id: number
  occurredAt: number
  message: string
  detail: string
  stackTrace: string
  context: Record<string, unknown>
}

export interface ErrorGroupDetail extends ErrorGroup {
  samples: ErrorSample[]
}

export interface ServerDetail {
  now: number
  server: Server
  checks: Check[]
  /** The range drawn: the one asked for, or the shortest that holds the last day's data. */
  range: RangeName
  rangeMs: number
  series: SeriesPoint[]
  bucketMs: number
  checkTrouble: CheckTrouble[]
  topRoutes: RouteStats[]
  errorGroups: ErrorGroup[]
  /** Each of these is empty, or missing, for a server whose agent doesn't send the field. */
  pools: MemoryPool[]
  deploys: Deploy[]
  slowRequests: SlowRequest[]
  database?: DatabaseStats
}

export type ErrorWindow = '1h' | '24h' | '7d' | '30d' | 'all'
export type ErrorState = 'open' | 'resolved' | 'muted' | 'all'
export type ErrorAction = 'resolve' | 'reopen' | 'mute' | 'unmute'

export interface ErrorFilters {
  server: string
  environment: string
  type: string
  q: string
  window: ErrorWindow
  state: ErrorState
}

export interface ErrorList {
  now: number
  window: ErrorWindow
  trend: { from: number; barMs: number }
  groups: ErrorGroup[]
  servers: { id: string; name: string }[]
  environments: string[]
  types: string[]
}

/** An API key made in the dashboard for one person, and the servers that registered with it. */
export interface ApiKey {
  id: string
  name: string
  /** the key's first characters, to tell keys apart */
  prefix: string
  createdAt: number
  lastUsedAt?: number
  revokedAt?: number
  servers: { id: string; name: string }[]
}

export interface KeyList {
  now: number
  keys: ApiKey[]
  /** keys set in MONITOR_API_KEYS, and the servers using one of them */
  environment: { keys: number; servers: { id: string; name: string }[] }
}

export interface CreatedKey {
  key: ApiKey
  /** the key itself: sent once, when it is made */
  secret: string
}
