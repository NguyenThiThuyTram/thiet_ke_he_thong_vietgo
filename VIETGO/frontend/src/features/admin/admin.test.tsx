import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { ApiError, apiClient } from '@/services/api-client'
import { AdminDashboardPage } from './AdminDashboardPage'
import { adminService, validateVerification } from './service'

const configuration = vi.hoisted(() => ({ apiBaseUrl: 'http://localhost:3000/api/v1' }))
vi.mock('@/config/env', () => ({ env: configuration }))
const session = { userId: '-13', sessionKey: 'admin-test' }
function mount(element: ReactElement) {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{element}</MemoryRouter></QueryClientProvider>)
}
afterEach(() => { cleanup(); vi.restoreAllMocks() })

it('renders API dashboard KPIs, distinguishes zero and missing data, and displays loading', async () => {
  const request = vi.spyOn(apiClient, 'request').mockResolvedValue({ shipmentCount: 0, pendingBookingCount: null, unknownBookingCount: 0, integrationErrorCount: 5 })
  mount(<AdminDashboardPage session={session} />)
  expect(screen.getByText('Đang tải')).toBeVisible()
  const metrics = await screen.findByRole('region', { name: 'Chỉ số toàn thời gian' })
  expect(within(metrics).getAllByText('0')).toHaveLength(2)
  expect(within(metrics).getByText('Chưa xác định')).toBeVisible()
  expect(within(metrics).getByText('5')).toBeVisible()
  expect(request).toHaveBeenCalledWith('/admin/dashboard', expect.anything())
})

it('keeps API dashboard in error state without falling back to mock', async () => {
  vi.spyOn(apiClient, 'request').mockRejectedValue(new ApiError('http', 'denied', 403))
  mount(<AdminDashboardPage session={session} />)
  expect(await screen.findByText(/không có quyền/)).toBeVisible()
  expect(screen.queryByRole('region', { name: 'Chỉ số toàn thời gian' })).not.toBeInTheDocument()
})



it('sends only contract pagination and uses the verification route, never the booking create route', async () => {
  const request = vi.spyOn(apiClient, 'request').mockResolvedValue({})
  await adminService.shipments(2)
  await adminService.issues(3)
  await adminService.shipment('-41')
  await adminService.verify('-41', { method: 'CARRIER_LOOKUP' })
  expect(request.mock.calls.map(([path]) => path)).toEqual([
    '/admin/shipments?page=2&pageSize=20', '/admin/integration-issues?page=3&pageSize=20', '/admin/shipments/-41', '/admin/shipments/-41/booking-verifications',
  ])
  expect(JSON.parse(request.mock.lastCall?.[1]?.body as string)).toEqual({ method: 'CARRIER_LOOKUP' })
  expect(() => validateVerification({ method: 'MANUAL_EVIDENCE', confirmedOutcome: 'SUCCESS', evidenceNote: 'Đã gọi hãng' })).toThrow('mã vận đơn hãng')
  expect(() => validateVerification({ method: 'MANUAL_EVIDENCE', confirmedOutcome: 'FAILED', evidenceNote: ' ' })).toThrow('căn cứ')
})
