import { act, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { apiClient, setAuthTokenProvider } from '@/services/api-client'
import { QuotesRoute } from './QuotesRoute'

const config = vi.hoisted(() => ({ apiMode: 'api', apiBaseUrl: 'http://localhost:3000/api/v1' }))
vi.mock('@/config/env', () => ({ env: config }))
vi.mock('./QuotesPage', () => ({ QuotesPage: () => <div>Quotes form under test</div> }))
const session = (extra = {}) => ({ token: 'synthetic-test-session', authenticationMode: 'LOCAL_TEST_SESSION', expiresAt: new Date(Date.now() + 60000).toISOString(), addresses: [], ...extra })
function broker(value = session()) {
  vi.stubEnv('VITE_QUOTES_LOCAL_SESSION_URL', 'http://127.0.0.1:3031/session')
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(value)))
  vi.stubGlobal('fetch', fetch)
  return fetch
}
async function authorization(fetch: ReturnType<typeof vi.fn>) {
  fetch.mockResolvedValue(new Response('{}'))
  await apiClient.request('probe')
  return new Headers(fetch.mock.calls.at(-1)![1].headers).get('Authorization')
}
afterEach(() => { setAuthTokenProvider(); vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); config.apiBaseUrl = 'http://localhost:3000/api/v1' })

it('local session owns only its registration and releases it on unmount', async () => {
  const fetch = broker(), view = render(<QuotesRoute/>)
  await screen.findByText('Quotes form under test')
  expect(await authorization(fetch)).toBe('Bearer synthetic-test-session')
  expect(fetch.mock.calls.at(-1)![1].redirect).toBe('error')
  view.unmount()
  expect(await authorization(fetch)).toBeNull()
})
it('does not overwrite an existing official Auth provider', async () => {
  setAuthTokenProvider(() => 'official-auth-test')
  const fetch = broker(), view = render(<QuotesRoute/>)
  await screen.findByText(/fallback mock/)
  view.unmount()
  expect(await authorization(fetch)).toBe('Bearer official-auth-test')
})
it('unmount does not clear Auth installed after the test session', async () => {
  const fetch = broker(), view = render(<QuotesRoute/>)
  await screen.findByText('Quotes form under test')
  setAuthTokenProvider(() => 'new-official-auth')
  view.unmount()
  expect(await authorization(fetch)).toBe('Bearer new-official-auth')
})
it.each([false, true])('expiry releases only the local provider (Auth replaced: %s)', async replaced => {
  vi.useFakeTimers()
  const fetch = broker()
  render(<QuotesRoute/>)
  await act(async () => {})
  expect(screen.getByText('Quotes form under test')).toBeInTheDocument()
  if (replaced) setAuthTokenProvider(() => 'new-official-auth')
  await act(async () => { await vi.advanceTimersByTimeAsync(60001) })
  expect(screen.queryByText('Quotes form under test')).not.toBeInTheDocument()
  expect(await authorization(fetch)).toBe(replaced ? 'Bearer new-official-auth' : null)
})
it.each([false, true])('malformed initialInput leaves the provider unchanged (official Auth: %s)', async official => {
  if (official) setAuthTokenProvider(() => 'official-auth-test')
  const fetch = broker(session({ initialInput: { sender: {} } })), view = render(<QuotesRoute/>)
  await screen.findByText(/fallback mock/)
  expect(screen.queryByText('Quotes form under test')).not.toBeInTheDocument()
  expect(await authorization(fetch)).toBe(official ? 'Bearer official-auth-test' : null)
  view.unmount()
})
it('late broker completion after unmount cannot install a provider', async () => {
  vi.stubEnv('VITE_QUOTES_LOCAL_SESSION_URL', 'http://127.0.0.1:3031/session')
  let resolve!: (value: Response) => void
  const fetch = vi.fn().mockReturnValue(new Promise<Response>(r => { resolve = r }))
  vi.stubGlobal('fetch', fetch)
  const view = render(<QuotesRoute/>); view.unmount()
  await act(async () => { resolve(new Response(JSON.stringify(session()))) })
  expect(await authorization(fetch)).toBeNull()
})
it('failed broker connection cannot fall back to form or mock', async () => {
  broker(); vi.mocked(fetch).mockResolvedValue(new Response('', { status: 403 }))
  render(<QuotesRoute/>)
  await screen.findByText(/fallback mock/)
  expect(screen.queryByText('Quotes form under test')).not.toBeInTheDocument()
})
it.each(['https://untrusted.invalid/session', 'http://127.0.0.1:3031/session?token=bad'])('refuses unsafe broker %s without a request', async url => {
  vi.stubEnv('VITE_QUOTES_LOCAL_SESSION_URL', url)
  const fetch = vi.fn(); vi.stubGlobal('fetch', fetch)
  render(<QuotesRoute/>)
  await screen.findByText(/fallback mock/)
  expect(fetch).not.toHaveBeenCalled()
})
it('refuses a remote API before acquiring or fetching a test JWT', async () => {
  config.apiBaseUrl = 'https://remote.invalid/api/v1'
  const fetch = broker()
  render(<QuotesRoute/>)
  await screen.findByText(/fallback mock/)
  expect(fetch).not.toHaveBeenCalled()
})
it('production builds cannot activate development session URL', async () => {
  vi.stubEnv('DEV', false)
  const fetch = broker()
  render(<QuotesRoute/>)
  await screen.findByText('Quotes form under test')
  expect(fetch).not.toHaveBeenCalled()
})
