import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { SessionContext } from '@/features/auth/session'
import { routes } from '@/routes/router'
import { createMemoryRouter, RouterProvider, MemoryRouter, Routes, Route } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { ApiError, apiClient } from '@/services/api-client'
import userEvent from '@testing-library/user-event'
import { adminComplaints } from './complaint-shops'
import { AdminShipmentsPage } from './AdminShipmentsPage'
import { demoComplaints } from '../complaints/demo'
import { AdminComplaintsPage } from './AdminComplaintsPage'
import { AdminIntegrationPage } from './AdminIntegrationPage'
import { AdminDashboardPage } from './AdminDashboardPage'
import { adminService, validateVerification } from './service'

const configuration = vi.hoisted(() => ({ apiBaseUrl: 'http://localhost:3000/api/v1' }))
vi.mock('@/config/env', () => ({ env: configuration }))
const session = { userId: '-13', sessionKey: 'admin-test' }
function mount(element: ReactElement, path = '/') {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter initialEntries={[path]}>{element}</MemoryRouter></QueryClientProvider>)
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
  expect(screen.getByRole('link', { name: /Mới tiếp nhận/ })).toHaveAttribute('href', '/admin/khieu-nai?status=OPEN')
  expect(screen.getByRole('link', { name: /Chờ kết quả từ hãng/ })).toHaveAttribute('href', '/admin/khieu-nai?status=WAITING_CARRIER')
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
  detail.ticket.assignedToUserId = session.userId
  detail.ticket.status = forwardingStatus === 'SENT' ? 'CLOSED' : 'IN_REVIEW'
  detail.ticket.forwardingStatus = forwardingStatus
  vi.spyOn(apiClient, 'request').mockImplementation(async path => path === '/complaints/81'
    ? detail as never : { items: [detail.ticket], page: 1, pageSize: 20, total: 1 } as never)
  mount(<Routes><Route path="/" element={<AdminComplaintsPage session={session} />} />
    <Route path="/admin/khieu-nai/:complaintId" element={<AdminComplaintsPage session={session} />} /></Routes>)
  expect(await screen.findByText('VG-C-81')).toBeVisible()
  await userEvent.click(screen.getByRole('link', { name: /Xử lý/ }))
  expect(await screen.findByRole('link', { name: detail.ticket.vietgoTrackingCode ?? '41' })).toHaveAttribute('href', '/admin/van-don/41')
  expect(screen.queryByText(/Chưa xác minh quyền GHN/)).not.toBeInTheDocument()
  if (forwardingStatus === 'SENT') {
    expect(screen.queryByLabelText('Thao tác')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Kết quả chuyển tiếp')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Tệp chứng từ')).not.toBeInTheDocument()
  } else {
    await userEvent.click(screen.getByRole('button', { name: forwardingStatus === 'UNKNOWN' ? 'Xác nhận kết quả chuyển tiếp' : 'Chuyển tiếp hãng vận chuyển' }))
    if (forwardingStatus === 'UNKNOWN') {
      const options = within(screen.getByLabelText('Kết quả chuyển tiếp')).getAllByRole('option')
      expect(options.map(item => item.getAttribute('value'))).toEqual(['', 'SENT', 'FAILED', 'UNKNOWN'])
    } else expect(screen.queryByLabelText('Kết quả chuyển tiếp')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: forwardingStatus === 'UNKNOWN' ? 'Xác nhận kết quả chuyển tiếp' : 'Xác nhận chuyển tiếp' })).toBeDisabled()
  }
})

it('searches every page by Shop name or exact owner id and rejects incomplete results', async () => {
  const request = vi.spyOn(apiClient, 'request').mockImplementation(async path => {
    if (path.startsWith('/admin/complaints')) {
      const page = Number(new URL(path, 'http://test').searchParams.get('page'))
      return { page, total: 2, pageSize: 1, items: [{ id: String(page), shipmentId: String(page), code: 'VG-C-' + page, subject: page === 1 ? 'Đồ gỗ' : 'Hỏng', vietgoTrackingCode: 'SKU-' + page }] } as never
    }
    const second = path.includes('/2')
    return { ownerUserId: second ? '21' : '2', ownerName: second ? 'Đồ gỗ' : 'Shop A' } as never
  })
  const search = (term: string) => adminComplaints(1, undefined, '', term, new AbortController().signal)
  expect((await search('do go')).items.map(row => row.id)).toEqual(['2'])
  expect((await search('#2')).items.map(row => row.id)).toEqual(['1'])
  const combined = (q: string, page = 1) => adminComplaints(page, 'OPEN', q, '', new AbortController().signal)
  expect(await combined('  ĐO   GO ')).toMatchObject({ total: 2, items: [{ id: '1' }] })
  expect(await combined('do go', 2)).toMatchObject({ total: 2, items: [{ id: '2' }] })
  for (const q of ['hong', 'vg-c-2', 'sku-2', '#21', '21']) {
    expect((await combined(q)).items.map(row => row.id)).toEqual(['2'])
  }
  expect(await adminComplaints(1, 'OPEN', 'hong', '#2', new AbortController().signal)).toMatchObject({ total: 0 })
  request.mockResolvedValueOnce({ pageSize: 1, items: [{ id: '1', shipmentId: '1' }], total: 1 })
    .mockRejectedValueOnce(new Error('missing owner'))
  await expect(search('test')).rejects.toThrow('missing owner')
})

it('links incident references to their own domain and distinguishes errors from timeouts and uncertainty', async () => {
  const items = ['CARRIER_ERROR', 'CARRIER_TIMEOUT', 'BOOKING_UNKNOWN'].map((code, index) => ({
    code, operation: index === 0 ? 'COMPLAINT' : 'BOOKING', referenceId: String(index + 1),
    occurredAt: '2026-12-01T00:00:00Z', carrier: 'GHN', message: 'Fixture',
  }))
  vi.spyOn(apiClient, 'request').mockResolvedValue({ items, page: 1, pageSize: 20, total: 3, timeoutCount: 1, errorCount: 1 })
  mount(<AdminIntegrationPage session={session} />)
  const table = within(await screen.findByRole('table'))
  expect(table.getByRole('link', { name: 'Khiếu nại #1' })).toHaveAttribute('href', '/admin/khieu-nai/1')
  expect(table.getByRole('link', { name: 'Vận đơn #2' })).toHaveAttribute('href', '/admin/van-don/2')
  expect(table.getByText('Lỗi tích hợp')).toHaveStyle({ color: '#B91C1C' })
  expect(table.getByText('Hết thời gian chờ')).toHaveStyle({ color: '#92400E' })
  expect(table.getByText('Chưa xác định')).toHaveStyle({ color: '#92400E' })
})

it('requires a reason before confirming rejection after a carrier response', async () => {
  const detail = demoComplaints.detail('83')
  detail.ticket.assignedToUserId = session.userId
  const forwarded = detail.history.find(item => item.eventType === 'FORWARDED_MANUAL')!
  detail.history.push({ ...forwarded, id: 'response', eventType: 'CARRIER_RESPONSE', actorType: 'CARRIER',
    occurredAt: forwarded.occurredAt, toStatus: null, message: 'TEST' })
  vi.spyOn(apiClient, 'request').mockImplementation(async path => path === '/complaints/83' ? detail as never : {} as never)
  mount(<Routes><Route path="/admin/khieu-nai/:complaintId" element={<AdminComplaintsPage session={session} />} /></Routes>, '/admin/khieu-nai/83')
  // The fixture uses the same detail route as a direct Admin link.
  await userEvent.click(await screen.findByRole('button', { name: 'Từ chối khiếu nại' }))
  const confirm = screen.getByRole('button', { name: 'Xác nhận từ chối và đóng khiếu nại' })
  expect(confirm).toBeDisabled()
  await userEvent.type(screen.getByLabelText('Lý do và căn cứ từ chối'), 'Chưa đủ căn cứ')
  expect(confirm).toBeEnabled()
})

function mountAdminRoute(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const user = { id: '3', role: 'ADMIN' as const, fullName: 'Admin', email: 'test@example.invalid', phone: null }
  const auth = { session: { user, expiresAt: Date.now() + 60000, accessToken: 'fixture' }, loading: false, login: vi.fn(), logout: vi.fn() }
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <SessionContext.Provider value={auth}><RouterProvider router={router} /></SessionContext.Provider>
  </QueryClientProvider>)
  return router
}

it('opens a complaint through the actual protected Admin router and retains the combined filter', async () => {
  const user = userEvent.setup()
  const detail = demoComplaints.detail('81')
  detail.ticket.id = '2'
  vi.spyOn(apiClient, 'request').mockImplementation(async path => {
    if (path === '/complaints/2') return detail as never
    if (path.startsWith('/admin/complaints?')) return { items: [detail.ticket], page: 1, pageSize: 20, total: 1 } as never
    return { ownerName: 'Thử nghiệm', ownerUserId: '2', carrier: 'GHTK' } as never
  })
  const router = mountAdminRoute('/admin/khieu-nai?status=OPEN&page=3')
  const form = await screen.findByRole('search')
  await user.type(within(form).getByRole('searchbox'), '#2{Enter}')
  expect(router.state.location.search).toBe('?status=OPEN&q=%232')
  await user.click(await screen.findByRole('link', { name: /Xử lý/ }))
  expect(await screen.findByRole('region', { name: 'Chi tiết khiếu nại' })).toBeVisible()
  expect(router.state.location.pathname).toBe('/admin/khieu-nai/2')
  await user.click(screen.getByRole('link', { name: 'Quay lại danh sách khiếu nại' }))
  expect(await screen.findByRole('searchbox')).toHaveValue('#2')
  await user.click(screen.getByRole('button', { name: 'Xóa bộ lọc' }))
  expect(router.state.location.search).toBe('')
})

it.each([[404, 'Không tìm thấy khiếu nại'], [403, 'Bạn không có quyền xem khiếu nại này']] as const)(
  'distinguishes HTTP %s on a direct detail URL from a missing route', async (status, message) => {
    vi.spyOn(apiClient, 'request').mockRejectedValue(new ApiError('http', 'fixture', status))
    mountAdminRoute('/admin/khieu-nai/2')
    expect(await screen.findByText(message)).toBeVisible()
    expect(screen.queryByText('Không tìm thấy trang')).not.toBeInTheDocument()
  })

it.each(['unavailable', 'legacy', 'PENDING', 'UNKNOWN', 'SENT', 'FAILED', 'NOT_SENT'] as const)(
  'uses Admin GET eligibility and prevents duplicate API forwarding for %s', async state => {
    const detail = demoComplaints.detail('81')
    const available = state === 'NOT_SENT' || state === 'FAILED'
    detail.ticket.assignedToUserId = '3'
    detail.ticket.status = state === 'SENT' ? 'WAITING_CARRIER' : 'IN_REVIEW'
    detail.ticket.forwardingMethod = 'GHN_API'
    detail.ticket.forwardingStatus = state === 'unavailable' || state === 'legacy' ? 'NOT_SENT' : state
    if (state !== 'legacy') detail.apiForwarding = { available, reasons: available ? [] : ['TEST gateway unavailable'] }
    let finish!: () => void
    const pending = new Promise<void>(resolve => { finish = resolve })
    let submitted = false
    const request = vi.spyOn(apiClient, 'request').mockImplementation(async path => {
      if (path === '/admin/complaints/81/forward') {
        await pending
        submitted = true
        return { ...detail.ticket, forwardingStatus: 'UNKNOWN' } as never
      }
      if (path === '/complaints/81') return (submitted ? { ...detail, ticket: { ...detail.ticket, forwardingStatus: 'UNKNOWN' },
        apiForwarding: { available: false, reasons: ['TEST verify'] } } : detail) as never
      return { ownerName: 'TEST', ownerUserId: '2', carrier: 'GHN' } as never
    })
    mountAdminRoute('/admin/khieu-nai/81')
    await screen.findByRole('region', { name: 'Chi tiết khiếu nại' })
    expect(screen.queryByText('Gửi khiếu nại qua GHN API')).not.toBeInTheDocument()
    if (state === 'UNKNOWN') {
      await userEvent.click(screen.getByRole('button', { name: 'Xác nhận kết quả chuyển tiếp' }))
      expect(screen.getByRole('button', { name: 'Xác nhận kết quả chuyển tiếp' })).toBeDisabled()
      expect(screen.queryByText('Gửi khiếu nại qua GHN API')).not.toBeInTheDocument()
      return
    }
    if (state === 'SENT' || state === 'PENDING') {
      expect(screen.queryByRole('button', { name: 'Chuyển tiếp hãng vận chuyển' })).not.toBeInTheDocument()
      return
    }
    await userEvent.click(screen.getByRole('button', { name: 'Chuyển tiếp hãng vận chuyển' }))
    const button = await screen.findByRole('button', { name: 'Gửi khiếu nại qua GHN API' })
    if (!available) {
      expect(button).toBeDisabled()
      if (state === 'unavailable') expect(screen.getByText('TEST gateway unavailable')).toBeVisible()
      if (state === 'legacy') expect(screen.getByText(/Máy chủ chưa cung cấp/)).toBeVisible()
      return
    }
    await waitFor(() => expect(button).toBeEnabled())
    const modal = HTMLDialogElement.prototype
    const polyfill = !('showModal' in modal)
    if (polyfill) {
      Object.defineProperty(modal, 'showModal', { configurable: true, value(this: HTMLDialogElement) { this.open = true } })
      Object.defineProperty(modal, 'close', { configurable: true, value(this: HTMLDialogElement) { this.open = false } })
    }
    try {
      const sends = () => request.mock.calls.filter(([path]) => path.endsWith('/forward'))
      await userEvent.click(button)
      expect(sends()).toHaveLength(0)
      await userEvent.dblClick(screen.getByRole('button', { name: 'Xác nhận gửi GHN' }))
      expect(button).toBeDisabled()
      expect(screen.getByLabelText('Kênh liên hệ')).toBeDisabled()
      finish()
      expect(await screen.findByRole('button', { name: 'Xác nhận kết quả chuyển tiếp' })).toBeVisible()
      expect(screen.queryByText('Gửi khiếu nại qua GHN API')).not.toBeInTheDocument()
      expect(sends()).toEqual([['/admin/complaints/81/forward', { method: 'POST' }]])
    } finally {
      finish()
      if (polyfill) { Reflect.deleteProperty(modal, 'showModal'); Reflect.deleteProperty(modal, 'close') }
    }
  })
