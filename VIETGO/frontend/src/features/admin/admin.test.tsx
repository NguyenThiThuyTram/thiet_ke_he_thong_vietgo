import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { ApiError, apiClient } from '@/services/api-client'
import userEvent from '@testing-library/user-event'
import { AdminShipmentsPage } from './AdminShipmentsPage'
import { demoComplaints } from '../complaints/demo'
import { AdminComplaintsPage } from './AdminComplaintsPage'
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
  expect(within(metrics).getAllByRole('link').map(link => link.getAttribute('href'))).toEqual([
    '/admin/van-don', '/admin/van-don?bookingStatus=PENDING', '/admin/van-don?bookingStatus=UNKNOWN', '/admin/tich-hop?type=ERROR',
  ])
  expect(screen.getByRole('link', { name: /Chờ CSKH tiếp nhận/ })).toHaveAttribute('href', '/admin/khieu-nai?status=OPEN')
  expect(screen.getByRole('link', { name: /Chờ hãng phản hồi/ })).toHaveAttribute('href', '/admin/khieu-nai?status=WAITING_CARRIER')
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

it('keeps server filters through pagination and resets them on clear', async () => {
  const user = userEvent.setup()
  const request = vi.spyOn(apiClient, 'request').mockResolvedValueOnce({ items: [], page: 1, pageSize: 20, total: 0 })
    .mockResolvedValueOnce({ items: [{ id: '-4', vietgoTrackingCode: 'VG-4', bookingStatus: 'PENDING', carrier: 'GHN' }], page: 1, pageSize: 20, total: 21 })
    .mockResolvedValueOnce({ items: [], page: 2, pageSize: 20, total: 21 })
    .mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 })
  mount(<AdminShipmentsPage session={session} />)
  expect(await screen.findByText('Chưa có vận đơn')).toBeVisible()
  await user.click(screen.getByRole('button', { name: /Đang xử lý/ }))
  expect(await screen.findByRole('link', { name: 'VG-4' })).toHaveAttribute('href', '/admin/van-don/-4?bookingStatus=PENDING')
  await user.click(screen.getByRole('button', { name: 'Sau' }))
  expect(await screen.findByText('Trang 2 / 2')).toBeVisible()
  expect(request.mock.lastCall?.[0]).toBe('/admin/shipments?page=2&pageSize=20&bookingStatus=PENDING')
  await user.click(screen.getByRole('button', { name: 'Xóa bộ lọc' }))
  expect(screen.getByRole('button', { name: /Tất cả/ })).toHaveAttribute('aria-pressed', 'true')
  expect(await screen.findByText('Chưa có vận đơn')).toBeVisible()
})

it.each(['FAILED', 'UNKNOWN', 'SENT'] as const)('limits GHTK manual actions after %s', async forwardingStatus => {
  const detail = demoComplaints.detail('81')
  detail.ticket.status = forwardingStatus === 'SENT' ? 'CLOSED' : 'IN_REVIEW'
  detail.ticket.forwardingStatus = forwardingStatus
  vi.spyOn(apiClient, 'request').mockImplementation(async path => path === '/complaints/81'
    ? detail as never : { items: [detail.ticket], page: 1, pageSize: 20, total: 1 } as never)
  mount(<AdminComplaintsPage session={session} />)
  await userEvent.click(await screen.findByText('VG-C-81'))
  expect(await screen.findByRole('link', { name: '41' })).toHaveAttribute('href', '/admin/van-don/41')
  expect(screen.queryByText(/Chưa xác minh quyền GHN/)).not.toBeInTheDocument()
  if (forwardingStatus === 'SENT') {
    expect(screen.queryByLabelText('Thao tác')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Kết quả chuyển tiếp')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Tệp chứng từ')).not.toBeInTheDocument()
  } else {
    const options = within(screen.getByLabelText('Kết quả chuyển tiếp')).getAllByRole('option')
    expect(options.map(item => item.getAttribute('value'))).toEqual(forwardingStatus === 'UNKNOWN'
      ? ['', 'SENT', 'FAILED'] : ['', 'SENT', 'FAILED', 'UNKNOWN'])
    expect(screen.getByRole('button', { name: forwardingStatus === 'UNKNOWN' ? 'Lưu xác minh' : 'Lưu chuyển tiếp' })).toBeDisabled()
  }
})
