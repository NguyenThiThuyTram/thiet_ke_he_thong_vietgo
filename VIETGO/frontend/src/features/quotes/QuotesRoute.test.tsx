import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { setAuthTokenProvider } from '@/services/api-client'
import { QuotesRoute } from './QuotesRoute'

vi.mock('@/config/env', () => ({ env: { apiMode: 'api' } }))
vi.mock('@/services/api-client', () => ({ setAuthTokenProvider: vi.fn() }))
vi.mock('./QuotesPage', () => ({ QuotesPage: () => <div>Quotes form under test</div> }))
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks() })

it('keeps an explicitly enabled local test session in memory and clears provider on unmount', async () => {
  vi.stubEnv('VITE_QUOTES_LOCAL_SESSION_URL', 'http://127.0.0.1:3031/session')
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ token: 'synthetic-test-session',
    authenticationMode: 'LOCAL_TEST_SESSION', expiresAt: new Date(Date.now() + 60000).toISOString(), addresses: [] }))))
  const view = render(<QuotesRoute/>)
  await screen.findByText('Quotes form under test')
  expect(setAuthTokenProvider).toHaveBeenCalledWith(expect.any(Function))
  expect(screen.getByText('Phiên USER kiểm thử · API carrier thật')).toBeInTheDocument()
  view.unmount()
  expect(vi.mocked(setAuthTokenProvider).mock.calls.at(-1)).toEqual([])
})
it('failed broker connection cannot fall back to a form or mock rates', async () => {
  vi.stubEnv('VITE_QUOTES_LOCAL_SESSION_URL', 'http://127.0.0.1:3031/session')
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 403 })))
  render(<QuotesRoute/>)
  await screen.findByText(/Phiên chưa sẵn sàng hoặc đã hết hạn/)
  expect(screen.queryByText('Quotes form under test')).not.toBeInTheDocument()
})
it('refuses an external session endpoint without transmitting a request', async () => {
  vi.stubEnv('VITE_QUOTES_LOCAL_SESSION_URL', 'https://untrusted.invalid/session')
  const fetch = vi.fn(); vi.stubGlobal('fetch', fetch)
  render(<QuotesRoute/>)
  await screen.findByText(/Phiên chưa sẵn sàng hoặc đã hết hạn/)
  expect(fetch).not.toHaveBeenCalled()
})
it('production builds cannot activate the development session URL', async () => {
  vi.stubEnv('DEV', false)
  vi.stubEnv('VITE_QUOTES_LOCAL_SESSION_URL', 'http://127.0.0.1:3031/session')
  const fetch = vi.fn(); vi.stubGlobal('fetch', fetch)
  render(<QuotesRoute/>)
  await waitFor(() => expect(screen.getByText('Quotes form under test')).toBeInTheDocument())
  expect(fetch).not.toHaveBeenCalled()
})
