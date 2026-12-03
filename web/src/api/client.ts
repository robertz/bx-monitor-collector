import type { Session } from './types'

export class ApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

let csrfToken = ''
let onUnauthorized: () => void = () => {}

/** The App registers this so any 401 sends you back to the login screen. */
export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler
}

interface RequestOptions {
  method?: string
  json?: unknown
}

async function send(path: string, options: RequestOptions): Promise<Response> {
  const method = options.method ?? 'GET'
  const headers: Record<string, string> = { Accept: 'application/json' }
  let body: string | undefined
  if (options.json !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(options.json)
  }
  if (method !== 'GET' && csrfToken) {
    headers['X-CSRF-Token'] = csrfToken
  }
  return fetch(path, { method, headers, body, credentials: 'same-origin' })
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let response = await send(path, options)

  // A CSRF token from a session that has since expired: get a new one and retry once. Only that
  // refusal, which comes without a code: any other 403 would only be refused again.
  if (response.status === 403 && (options.method ?? 'GET') !== 'GET' && (await isCsrfRefusal(response))) {
    await fetchSession()
    response = await send(path, options)
  }

  if (response.status === 204) {
    return undefined as T
  }

  const text = await response.text()
  const data = text ? safeJson(text) : null

  if (!response.ok) {
    if (response.status === 401 && path !== '/api/ui/login') {
      onUnauthorized()
    }
    const payload = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
    throw new ApiError(response.status, String(payload.code ?? 'error'), String(payload.message ?? `Request failed (${response.status})`))
  }
  return data as T
}

async function isCsrfRefusal(response: Response): Promise<boolean> {
  const payload = safeJson(await response.clone().text())
  if (!payload || typeof payload !== 'object') return false
  const { code, message } = payload as { code?: unknown; message?: unknown }
  return code === undefined && /csrf/i.test(String(message ?? ''))
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** Who is logged in; also where the CSRF token for every later write comes from. */
export async function fetchSession(): Promise<Session> {
  const session = await request<Session>('/api/ui/session')
  csrfToken = session.csrfToken
  return session
}

export async function login(username: string, password: string): Promise<Session> {
  if (!csrfToken) {
    await fetchSession()
  }
  const session = await request<Session>('/api/ui/login', { method: 'POST', json: { username, password } })
  csrfToken = session.csrfToken
  return session
}

export async function logout(): Promise<void> {
  await request<void>('/api/ui/logout', { method: 'POST' })
  csrfToken = ''
}
