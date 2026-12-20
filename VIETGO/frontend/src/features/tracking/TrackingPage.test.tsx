import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { apiClient } from '@/services/api-client'
import { TrackingPanel } from './TrackingPage'

vi.mock('@/services/api-client', () => ({ apiClient: { request: vi.fn() } }))

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(<QueryClientProvider client={client}><TrackingPanel id="1" scope="test" demo={false} carrier="GHN" /></QueryClientProvider>)
}

it('shows the saved timeline without write controls', async () => {
  const request = vi.mocked(apiClient.request)
  request.mockImplementation(async (path, options) => {
    if (options?.method === 'POST') throw new Error('Unexpected write')
    if (path.includes('/events')) return { items: [], total: 0, pageSize: 20 } as never
    return { shipmentStatus: 'PICKED_UP', syncStatus: 'SUCCESS', lastCheckedAt: null, lastError: null } as never
  })
  renderPanel()
  expect(await screen.findByLabelText('Tiến trình vận chuyển')).toBeInTheDocument()
  expect(await screen.findByText('Chưa có cập nhật hành trình.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /trạng thái/i })).not.toBeInTheDocument()
  expect(request.mock.calls.every(([, options]) => !options?.method || options.method === 'GET')).toBe(true)
})

it('shows sample shipments without edit controls', async () => {
  vi.mocked(apiClient.request).mockImplementation(async path => (
    path.includes('/events') ? { items: [], total: 0, pageSize: 20 } : { shipmentStatus: 'DELIVERED', syncStatus: 'DEMO' }
  ) as never)
  renderPanel()
  expect(await screen.findByText('Đã giao')).toBeInTheDocument()
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
