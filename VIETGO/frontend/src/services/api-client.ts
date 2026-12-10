import { env } from '@/config/env'

export type ApiErrorKind = 'http' | 'network' | 'timeout' | 'aborted' | 'invalid_response'

export class ApiError extends Error {
  readonly kind: ApiErrorKind
  readonly status?: number
  readonly details?: unknown

  constructor(
    kind: ApiErrorKind,
    message: string,
    status?: number,
    details?: unknown,
  ) {
    super(message)
    this.name = 'ApiError'
    this.kind = kind
    this.status = status
    this.details = details
  }
}

type TokenProvider = () => string | null | undefined
let tokenProvider: TokenProvider | undefined

// Integration point only: the application does not persist or acquire tokens here.
export function setAuthTokenProvider(provider?: TokenProvider) {
  tokenProvider = provider
}

export type ApiRequestOptions = RequestInit & { timeoutMs?: number }

async function request<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const baseUrl = `${env.apiBaseUrl}/`
  const url = new URL(path.replace(/^\/+/, ''), baseUrl)
  if (url.origin !== new URL(baseUrl).origin || !url.pathname.startsWith(new URL(baseUrl).pathname)) {
    throw new Error('API path must stay inside VITE_API_BASE_URL.')
  }

  const { timeoutMs = 10000, signal, headers: suppliedHeaders, ...init } = options
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new Error('timeoutMs must be positive.')
  if (signal?.aborted) throw new ApiError('aborted', 'API request was aborted.')

  const headers = new Headers(suppliedHeaders)
  if (!headers.has('Accept')) headers.set('Accept', 'application/json')
  const token = tokenProvider?.()
  if (signal?.aborted) throw new ApiError('aborted', 'API request was aborted.')
  if (token && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`)

  const controller = new AbortController()
  let timedOut = false
  const abort = () => controller.abort()
  if (signal?.aborted) abort()
  else signal?.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  try {
    const response = await fetch(url, { ...init, headers, signal: controller.signal })
    const text = await response.text()
    let data: unknown
    if (text) {
      try {
        data = JSON.parse(text) as unknown
      } catch {
        if (response.ok) throw new ApiError('invalid_response', 'API returned invalid JSON.', response.status)
      }
    }
    if (!response.ok) throw new ApiError('http', `API request failed (${response.status}).`, response.status, data)
    return data as T
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (timedOut) throw new ApiError('timeout', 'API request timed out.')
    if (controller.signal.aborted) throw new ApiError('aborted', 'API request was aborted.')
    throw new ApiError('network', 'Unable to reach the API.')
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}

// The caller supplies method/body; requests are never retried automatically.
export const apiClient = { request }
