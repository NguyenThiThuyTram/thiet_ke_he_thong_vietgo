import { render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { apiClient, setAuthTokenProvider } from '@/services/api-client'
import { QuotesRoute } from './QuotesRoute'
import type { BookingSelection } from './schema'

const captured = vi.hoisted(() => ({ onSelectRate: undefined as ((s: BookingSelection) => void) | undefined }))
vi.mock('./QuotesPage', () => ({ QuotesPage: (props: { onSelectRate: (s: BookingSelection) => void }) => {
  captured.onSelectRate = props.onSelectRate; return <div>Quotes form under test</div>
} }))
afterEach(() => { setAuthTokenProvider(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

// R02/R03 regression after retiring the broker: configured URLs are inert and Auth retains ownership.
it.each([
  ['http://127.0.0.1:3031/session', true], ['http://127.0.0.1:3031/session', false],
  ['https://untrusted.invalid/session', true], ['https://untrusted.invalid/session', false],
  ['http://127.0.0.1:3031/session?token=bad', true], ['http://127.0.0.1:3031/session?token=bad', false],
  ['', true], ['', false],
] as const)('retired session URL %s is not fetched or installed (official Auth: %s)', async (url, official) => {
  vi.stubEnv('VITE_QUOTES_LOCAL_SESSION_URL', url)
  if (official) setAuthTokenProvider(() => 'synthetic-official-auth')
  const fetch = vi.fn().mockResolvedValue(new Response('{}')); vi.stubGlobal('fetch', fetch)
  const view = render(<QuotesRoute/>)
  expect(screen.getByText('Quotes form under test')).toBeInTheDocument()
  expect(fetch).not.toHaveBeenCalled()
  view.unmount()
  await apiClient.request('/probe')
  expect(new Headers(fetch.mock.calls[0]![1].headers).get('Authorization')).toBe(official ? 'Bearer synthetic-official-auth' : null)
})
it('unmount does not release a subsequently installed official session', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response('{}')); vi.stubGlobal('fetch', fetch)
  const view = render(<QuotesRoute/>); setAuthTokenProvider(() => 'synthetic-new-auth'); view.unmount()
  await apiClient.request('/probe')
  expect(new Headers(fetch.mock.calls[0]![1].headers).get('Authorization')).toBe('Bearer synthetic-new-auth')
})
it.each(['GHN', 'GHTK'] as const)('route refuses %s handoff even if a child invokes the callback', carrier => {
  const selected = vi.fn(); render(<QuotesRoute onSelectRate={selected}/>)
  // Only the carrier discriminant is needed: restriction must run before trusting any other child fields.
  captured.onSelectRate?.({ rate: { carrier } } as BookingSelection)
  expect(selected).not.toHaveBeenCalled()
})
