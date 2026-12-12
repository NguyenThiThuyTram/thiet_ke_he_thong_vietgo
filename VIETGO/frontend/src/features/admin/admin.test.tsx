import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ApiError, apiClient } from '@/services/api-client'
import { AdminDashboardPage } from './AdminDashboardPage'
import { AdminIntegrationPage } from './AdminIntegrationPage'
import { AdminShipmentsPage } from './AdminShipmentsPage'
import { adminService, validateVerification } from './service'

const configuration = vi.hoisted(() => ({ apiMode: 'mock' as 'mock' | 'api', apiBaseUrl: 'http://localhost:3000/api/v1' }))
vi.mock('@/config/env', () => ({ env: configuration }))
const session = { userId: '-13', sessionKey: 'admin-test' }
function mount(element: ReactElement) {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{element}</MemoryRouter></QueryClientProvider>)
}
beforeEach(() => { configuration.apiMode = 'mock' })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

it('renders API dashboard KPIs, distinguishes zero and missing data, and displays loading', async () => {
  configuration.apiMode = 'api'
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
  configuration.apiMode = 'api'
  vi.spyOn(apiClient, 'request').mockRejectedValue(new ApiError('http', 'denied', 403))
  mount(<AdminDashboardPage session={session} />)
  expect(await screen.findByText(/không có quyền/)).toBeVisible()
  expect(screen.queryByRole('region', { name: 'Chỉ số toàn thời gian' })).not.toBeInTheDocument()
})

it('shows timeout, UNKNOWN and errors independently in integration monitoring', async () => {
  mount(<AdminIntegrationPage />)
  expect(await screen.findByText('CARRIER_TIMEOUT')).toBeVisible()
  expect(screen.getByText('Hết thời gian chờ')).toBeVisible()
  expect(screen.getByText('Chưa xác định')).toBeVisible()
  expect(screen.getByText('Lỗi tích hợp')).toBeVisible()
  expect(screen.getByText('GHN · Booking')).toBeVisible()
})

it('sends only contract pagination and uses the verification route, never the booking create route', async () => {
  configuration.apiMode = 'api'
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

it('paginates shipments, separates booking and delivery, and changes UNKNOWN only from verification response', async () => {
  const user = userEvent.setup()
  mount(<AdminShipmentsPage />)
  const row = await screen.findByRole('row', { name: /VG-1042/ })
  expect(within(row).getByText('Đang xác minh kết quả')).toBeVisible()
  expect(within(row).getByText('Chưa xác định')).toBeVisible()
  await user.click(within(row).getByRole('button'))
  await user.click(await screen.findByRole('button', { name: 'Gửi xác minh' }))
  expect(await screen.findByText('Chưa xác định kết quả')).toBeVisible()
  await user.selectOptions(screen.getByLabelText('Phương thức xác minh'), 'MANUAL_EVIDENCE')
  await user.selectOptions(screen.getByLabelText('Kết quả đã xác minh'), 'SUCCESS')
  await user.type(screen.getByLabelText('Nguồn và căn cứ xác minh'), 'Đối chiếu hãng')
  expect(screen.getByRole('button', { name: 'Gửi xác minh' })).toBeDisabled()
  await user.type(screen.getByLabelText('Mã vận đơn hãng'), 'GHN-TEST')
  await user.type(screen.getByLabelText('Mã tham chiếu (tùy chọn)'), 'TICKET-42')
  await user.click(screen.getByRole('button', { name: 'Gửi xác minh' }))
  expect(await screen.findByText('Hãng xác nhận đã tạo')).toBeVisible()
  expect(screen.getByText(/Tham chiếu: TICKET-42/)).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Gửi xác minh' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Sau' }))
  expect(await screen.findByText('Trang 2 / 2')).toBeVisible()
})
