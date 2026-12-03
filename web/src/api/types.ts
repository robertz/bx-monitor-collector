export type CollectorState = 'online' | 'stale' | 'lost' | 'stopped'
export type ReportedStatus = 'ok' | 'degraded' | 'down'

export interface Session {
  authenticated: boolean
  user: string | null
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
  startedAt?: number
  registeredAt: number
  lastHeartbeatAt?: number
  lastSeenAt: number
  stoppedAt?: number
  stopReason?: string
  uptimeSec?: number
  heartbeatIntervalSec: number
  errors24h: number
  latest: LatestNumbers
}

export interface ServerList {
  now: number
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
}

export interface RouteStats {
  route: string
  count: number
  errorCount: number
  p95Ms: number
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
  series: SeriesPoint[]
  bucketMs: number
  topRoutes: RouteStats[]
  errorGroups: ErrorGroup[]
}

export interface ErrorList {
  now: number
  groups: ErrorGroup[]
}
