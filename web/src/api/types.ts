export type CollectorState = 'online' | 'stale' | 'lost' | 'stopped'
export type ReportedStatus = 'ok' | 'degraded' | 'down'

export interface Session {
  authenticated: boolean
  user?: string
  /** Whether a model is set up to explain errors; missing until logged in. */
  ai?: boolean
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
  /** Hashes of the server's configuration, from an agent that sends them: they can be compared, not read. */
  fingerprint?: ConfigFingerprint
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
  httpCount?: number
  httpErrorCount?: number
  httpMs?: number
  status4xx?: number
  status5xx?: number
  queryErrorCount?: number
  logWarnCount?: number
  logErrorCount?: number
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
  /** Requests answered 4xx and 5xx; only from an agent that knows the status. */
  status4xx?: number
  status5xx?: number
}

export interface ConfigFingerprint {
  config: string
  sections: Record<string, string>
  jvmArgs?: string
  timezone?: string
}

/** Another server of the same name and environment whose configuration hashes differently. */
export interface ConfigDifference {
  id: string
  host: string
  sections: string[]
  jvmArgs: boolean
  timezone?: string
}

/** Live threads by state at the latest heartbeat. */
export interface ThreadStates {
  runnable?: number
  blocked?: number
  waiting?: number
  timedWaiting?: number
  peak?: number
  daemon?: number
  deadlocked?: number
}

/** The machine as the JVM sees it; each part is missing where the platform doesn't give it. */
export interface Machine {
  cpuCount?: number
  loadAverage?: number
  systemCpuLoad?: number
  memoryTotalBytes?: number
  memoryFreeBytes?: number
  openFiles?: number
  maxFiles?: number
  container?: { memoryLimitBytes?: number; memoryUsedBytes?: number }
}

export interface ConnectionPool {
  datasource: string
  active?: number
  idle?: number
  total?: number
  waiting?: number
  max?: number
}

export interface FailedQuery {
  sql?: string
  message?: string
  datasource: string
  durationMs: number
  route?: string
  at: number
}

/** Warnings and errors the app logged in the last hour, by log. */
export interface LogStats {
  warnCount?: number
  errorCount?: number
  byLog: { name: string; warnCount: number; errorCount: number }[]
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
  errorCount?: number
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
  /** Queries the database refused, and transactions rolled back. */
  errorCount?: number
  rollbacks?: number
  datasources: DatasourceStats[]
  slowest: SlowQuery[]
  failed?: FailedQuery[]
}

export interface HostStats {
  name: string
  count: number
  errorCount: number
  totalMs: number
  p95Ms: number
}

export interface SlowCall {
  host: string
  method?: string
  path?: string
  status?: number
  durationMs: number
  route?: string
  at: number
}

/** The last hour's outbound HTTP calls, from an agent that reports them. */
export interface OutboundStats {
  count?: number
  errorCount?: number
  totalMs?: number
  p95Ms?: number
  hosts: HostStats[]
  slowest: SlowCall[]
}

/** One scheduled task's runs in the last hour. */
export interface TaskStats {
  scheduler: string
  name: string
  count: number
  errorCount: number
  totalMs: number
  maxMs: number
  lastRunAt: number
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

/** A model's read of an error group: a guess, kept until someone asks again. */
export interface ErrorExplanation {
  summary: string
  cause: string
  nextStep: string
  model: string
  createdAt: number
}

export interface ErrorGroupDetail extends ErrorGroup {
  samples: ErrorSample[]
  explanation?: ErrorExplanation
  /** A model is on it now: the answer, or `explanationError`, arrives with a later read. */
  explaining?: boolean
  explanationError?: string
}

export type FindingVerdict = 'wrong' | 'fixed'

/** A model's read of a server's numbers: what it thinks is wrong and what to do. A guess; the last twenty are kept. */
export interface ServerDiagnosis {
  id: number
  overview: string
  /** `verdict` is what a person said about it; the next diagnosis is told. */
  findings: { issue: string; evidence: string; fix: string; verdict?: FindingVerdict }[]
  /** What the model said it couldn't tell from the numbers. */
  unknowns: string[]
  model: string
  /** Who asked: a person, or the collector itself after a deploy or an alert. */
  reason: 'asked' | 'deploy' | 'alert'
  createdAt: number
}

/** The last thread dump asked of a server's agent: waited for, or here (`takenAt`), or never sent. */
export interface ThreadDumpStatus {
  requestedAt: number
  waiting: boolean
  takenAt?: number
  threadCount?: number
  truncated?: boolean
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
  outbound?: OutboundStats
  tasks?: TaskStats[]
  logs?: LogStats
  threads?: ThreadStates
  machine?: Machine
  connectionPools?: ConnectionPool[]
  configDiffers?: ConfigDifference[]
  diagnosis?: ServerDiagnosis
  earlierDiagnoses?: ServerDiagnosis[]
  /** Its bx-monitor is new enough (0.5.0) to be asked for a thread dump. */
  canThreadDump?: boolean
  threadDump?: ThreadDumpStatus
  /** A diagnosis runs after the request that asked for it: whether one is under way, and why the last one failed. */
  diagnosing?: boolean
  diagnosisError?: string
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
