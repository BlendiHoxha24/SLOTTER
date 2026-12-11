import type { ApiErrorBody } from '@slotter/shared'

/** Error thrown for any non-2xx API response, carrying the server's stable error code. */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details: { path: string; message: string }[]
  constructor(status: number, code: string, message: string, details: { path: string; message: string }[] = []) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

const BASE = '/api/v1'

function csrfToken(): string {
  const m = /(?:^|;\s*)slotter_csrf=([^;]+)/.exec(document.cookie)
  return m ? decodeURIComponent(m[1]) : ''
}

async function ensureCsrf() {
  if (!csrfToken()) await fetch(`${BASE}/categories`, { credentials: 'same-origin' })
}

type Body = Record<string, unknown> | unknown[] | FormData | undefined

// ---------- Slow-request signal ----------
// The API runs on a free instance that sleeps when idle; the first request after a quiet period waits
// while it starts. When any request has been waiting longer than SLOW_MS, the app says so (see
// SlowServerNotice) instead of showing an unexplained spinner. It only reports real waiting.
const SLOW_MS = 4000
let slowCount = 0
const slowListeners = new Set<() => void>()
function addSlow(delta: number) {
  const was = slowCount > 0
  slowCount += delta
  if (was !== slowCount > 0) for (const l of slowListeners) l()
}
export const slowRequests = {
  subscribe(l: () => void) {
    slowListeners.add(l)
    return () => void slowListeners.delete(l)
  },
  isSlow: () => slowCount > 0,
}

export async function api<T>(path: string, init: { method?: string; body?: Body; signal?: AbortSignal } = {}): Promise<T> {
  let slow = false
  const timer = setTimeout(() => {
    slow = true
    addSlow(1)
  }, SLOW_MS)
  try {
    return await request<T>(path, init)
  } finally {
    clearTimeout(timer)
    if (slow) addSlow(-1)
  }
}

async function request<T>(path: string, init: { method?: string; body?: Body; signal?: AbortSignal }): Promise<T> {
  const method = init.method ?? 'GET'
  const headers: Record<string, string> = { accept: 'application/json' }
  if (method !== 'GET') {
    await ensureCsrf()
    headers['x-csrf-token'] = csrfToken()
  }
  let body: BodyInit | undefined
  if (init.body instanceof FormData) body = init.body
  else if (init.body !== undefined) {
    headers['content-type'] = 'application/json'
    body = JSON.stringify(init.body)
  }

  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body, credentials: 'same-origin', signal: init.signal })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new ApiError(0, 'NETWORK', 'Cannot reach SLOTTER right now. Check your connection, or wait a moment while the server wakes up.')
  }
  if (res.status === 204) return undefined as T
  const text = await res.text()
  let json: unknown = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = null
  }
  if (!res.ok) {
    const err = (json as ApiErrorBody | null)?.error
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw new ApiError(res.status, 'UNAVAILABLE', 'The server is starting up or busy. Please try again in a few seconds.')
    }
    throw new ApiError(res.status, err?.code ?? 'ERROR', err?.message ?? 'Something went wrong', err?.details ?? [])
  }
  return json as T
}

export const get = <T>(path: string, signal?: AbortSignal) => api<T>(path, { signal })
export const post = <T>(path: string, body: Body = {}) => api<T>(path, { method: 'POST', body })
export const patch = <T>(path: string, body: Body = {}) => api<T>(path, { method: 'PATCH', body })
export const put = <T>(path: string, body: Body = {}) => api<T>(path, { method: 'PUT', body })
export const del = <T>(path: string, body?: Body) => api<T>(path, { method: 'DELETE', body })

export function qs(params: Record<string, string | number | undefined | null | false>) {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '' && v !== false) p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message
  if (e instanceof Error) return e.message
  return 'Something went wrong'
}
