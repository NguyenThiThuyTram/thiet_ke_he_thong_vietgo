import { afterEach, describe, expect, it, vi } from 'vitest'
import { readEnvironment } from '@/config/env'
import { apiClient, installLocalTestTokenProvider, setAuthTokenProvider } from './api-client'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  setAuthTokenProvider()
})

describe('API configuration', () => {
  it('defaults to the API and rejects invalid configuration', () => {
    expect(readEnvironment({})).toEqual({ apiBaseUrl: 'http://localhost:3000/api/v1', ghnSandboxBookingEnabled: false })
    expect(readEnvironment({ VITE_GHN_SANDBOX_BOOKING_ENABLED: 'true' }).ghnSandboxBookingEnabled).toBe(true)
    expect(readEnvironment({ VITE_GHN_SANDBOX_BOOKING_ENABLED: '1' }).ghnSandboxBookingEnabled).toBe(false)
    expect(() => readEnvironment({ VITE_API_BASE_URL: '/api' })).toThrow('VITE_API_BASE_URL')
  })
})

describe('API client', () => {
  it('local test provider refuses remote APIs and never transmits across origins', async () => {
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch)
    expect(() => installLocalTestTokenProvider(() => 'synthetic', 'https://remote.invalid/api')).toThrow()
    const release = installLocalTestTokenProvider(() => 'synthetic', 'http://localhost:9999/api')
    await expect(apiClient.request('probe')).rejects.toThrow('cannot leave')
    expect(fetch).not.toHaveBeenCalled()
    release()
  })
  it('diagnostic cleanup cannot clear an official provider installed afterward', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('{}')); vi.stubGlobal('fetch', fetch)
    const release = installLocalTestTokenProvider(() => 'synthetic', 'http://localhost:3000/api/v1')
    setAuthTokenProvider(() => 'official-test')
    release(); release()
    await apiClient.request('probe')
    expect(new Headers(fetch.mock.calls[0]![1].headers).get('Authorization')).toBe('Bearer official-test')
    expect(() => installLocalTestTokenProvider(() => 'synthetic', 'http://localhost:3000/api')).toThrow('already owned')
  })
  it('sends one request with injected authentication and parses JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: '1' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    setAuthTokenProvider(() => 'test-token')
    await expect(apiClient.request<{ id: string }>('example', { method: 'POST' })).resolves.toEqual({ id: '1' })
    expect(fetchMock).toHaveBeenCalledOnce()
    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit]
    expect(url.href).toBe('http://localhost:3000/api/v1/example')
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer test-token')
  })

  it('distinguishes HTTP and network errors without retries', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"message":"failed"}', { status: 503 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(apiClient.request('example', { method: 'POST' })).rejects.toMatchObject({ kind: 'http', status: 503 })
    expect(fetchMock).toHaveBeenCalledOnce()
    fetchMock.mockRejectedValueOnce(new TypeError('network failure'))
    await expect(apiClient.request('example')).rejects.toMatchObject({ kind: 'network' })
  })

  it('handles empty responses and invalid JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response('invalid JSON'))
    vi.stubGlobal('fetch', fetchMock)
    await expect(apiClient.request('example')).resolves.toBeUndefined()
    await expect(apiClient.request('example')).rejects.toMatchObject({ kind: 'invalid_response' })
  })

  it('reports timeout and caller cancellation distinctly', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn((_url: URL, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    })))
    const timed = apiClient.request('example', { timeoutMs: 20 })
    const timedAssertion = expect(timed).rejects.toMatchObject({ kind: 'timeout' })
    await vi.advanceTimersByTimeAsync(20)
    await timedAssertion

    const controller = new AbortController()
    const cancelled = apiClient.request('example', { signal: controller.signal })
    const cancelledAssertion = expect(cancelled).rejects.toMatchObject({ kind: 'aborted' })
    await Promise.resolve()
    controller.abort()
    await cancelledAssertion
  })

  it('does not send a request when the caller has already cancelled', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const controller = new AbortController()
    controller.abort()
    await expect(apiClient.request('example', { signal: controller.signal })).rejects.toMatchObject({ kind: 'aborted' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not send a request if the synchronous token provider cancels it', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const controller = new AbortController()
    setAuthTokenProvider(() => {
      controller.abort()
      return 'test-token'
    })
    await expect(apiClient.request('example', { signal: controller.signal })).rejects.toMatchObject({ kind: 'aborted' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('refuses paths outside the configured base URL', async () => {
    await expect(apiClient.request('../outside')).rejects.toThrow('API path')
    await expect(apiClient.request('https://other.example/')).rejects.toThrow('API path')
  })
})
