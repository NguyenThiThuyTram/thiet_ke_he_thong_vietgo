import { ComplaintHistory } from './complaint-view'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, apiClient } from '@/services/api-client'
import { availableActions } from '../admin/complaint-actions'
import { CreateComplaintPage } from './CreateComplaintPage'
import { ShopComplaintDetail } from './ShopComplaintDetail'
import { ComplaintsPage } from './ComplaintsPage'
import { demoComplaints, demoPage, demoShipments } from './demo'
import { complaintService } from './service'
import { finishAttempt, reserveAttempt, validDbId, validateEvidence } from './submission'
import { selectFiles, uploadBatch } from './upload-batch'
import { StatusMark } from './status'
import type { ComplaintInput, Evidence } from './types'

const configuration = vi.hoisted(() => ({ apiBaseUrl: 'http://localhost:3000/api/v1' }))
vi.mock('@/config/env', () => ({ env: configuration }))

const payload: ComplaintInput = { shipmentId: '-11', category: 'DELAYED', description: 'Đơn tới chậm' }
const session = { userId: '-2', sessionKey: 'session-1' }
function mount(element: ReactElement, path = '/app/khieu-nai') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const wrapper = (child: ReactElement) => <QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}>{child}</MemoryRouter></QueryClientProvider>
  const result = render(wrapper(element))
  return { ...result, replace: (child: ReactElement) => result.rerender(wrapper(child)) }
}

function mountRoutes(path: string) {
  const router = createMemoryRouter([
    { path: '/app/khieu-nai', element: <ComplaintsPage session={session} /> },
    { path: '/app/khieu-nai/tao-moi', element: <CreateComplaintPage session={session} /> },
    { path: '/app/khieu-nai/:complaintId', element: <ShopComplaintDetail session={session} /> },
  ], { initialEntries: [path] })
  render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>)
  return router
}

beforeEach(() => {
  sessionStorage.clear()
  let id = 0
  vi.stubGlobal('crypto', {
    subtle: { digest: async (_algorithm: string, bytes: Uint8Array) => Uint8Array.from(bytes, (byte) => byte ^ 0xc3).buffer },
    randomUUID: () => `test-uuid-${++id}`,
  })
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('Complaint service and submission', () => {
  it('keeps a key across repeat calls/reload with normalized payload and isolates users', async () => {
    const key = await reserveAttempt('api:-2', payload)
    expect(await reserveAttempt('api:-2', { ...payload, shipmentId: '-0011', description: ' Đơn tới chậm ' })).toBe(key)
    expect(await reserveAttempt('api:-2', { ...payload, subject: 'Giao hàng chậm' })).toBe(key)
    expect(await reserveAttempt('api:-3', payload)).not.toBe(key)
    await expect(reserveAttempt('api:-2', { ...payload, description: 'Nội dung khác' })).rejects.toThrow('chưa có kết quả')
    expect(sessionStorage.getItem('vietgo:complaint:pending:api:-2')).not.toContain(payload.description)
    finishAttempt('api:-2', key)
    expect(await reserveAttempt('api:-2', payload)).not.toBe(key)
  })

  it('validates negative bigint IDs, evidence type, size and total count', () => {
    expect(validDbId('-9223372036854775808')).toBe(true)
    expect(validDbId('9223372036854775808')).toBe(false)
    expect(validDbId('1e2')).toBe(false)
    const image = new File(['demo'], 'photo.jpg', { type: 'image/jpeg' })
    expect(() => validateEvidence(image, 4)).not.toThrow()
    expect(() => validateEvidence(image, 5)).toThrow('giới hạn 5')
    expect(() => validateEvidence(new File(['data'], 'test.exe'), 0)).toThrow('PDF')
    expect(() => validateEvidence(new File(['data'], 'pdf'), 0)).toThrow('PDF')
    expect(() => validateEvidence(new File(['data'], '../proof.pdf'), 0)).toThrow('Tên chứng từ')
    expect(() => validateEvidence(new File([new Uint8Array(5_000_001)], 'big.pdf'), 0)).toThrow('5.000.000')
  })

  it('uses exact JSON and multipart contracts and delegates authenticated Blob download', async () => {
      const request = vi.spyOn(apiClient, 'request').mockResolvedValue({})
    await complaintService.create(payload, 'stable-key')
    expect(request).toHaveBeenCalledWith('/complaints', expect.objectContaining({ method: 'POST', headers: expect.objectContaining({ 'Idempotency-Key': 'stable-key' }) }))
    const file = new File(['bytes'], 'proof.pdf', { type: 'application/pdf' })
    await complaintService.upload('-81', file, 'ghi chú', 0)
    const [path, options] = request.mock.lastCall!
    expect(path).toBe('/complaints/-81/evidence')
    expect(options?.headers).toBeUndefined()
    expect((options?.body as FormData).get('file')).toBe(file)
    expect((options?.body as FormData).get('note')).toBe('ghi chú')
    await expect(complaintService.download('-81', '-12')).rejects.toThrow('HTTP client')
    const blob = new Blob(['bytes'])
    const adapter = vi.fn().mockResolvedValue(blob)
    await expect(complaintService.download('-81', '-12', adapter)).resolves.toBe(blob)
    expect(adapter).toHaveBeenCalledWith('/complaints/-81/evidence/-12', { headers: { Accept: 'application/octet-stream' } })
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('does not offer resolution for a carrier response older than the latest forwarding', () => {
    const detail = demoComplaints.detail('83')
    detail.ticket.assignedToUserId = '3'
    const forwarded = detail.history.find((event) => event.eventType === 'FORWARDED_MANUAL')!
    detail.history.push({ ...forwarded, eventType: 'CARRIER_RESPONSE', occurredAt: '2026-12-08T12:00:00Z' })
    expect(availableActions(detail)).not.toContain('MARK_RESOLVED')
    detail.history.push({ ...forwarded, eventType: 'CARRIER_RESPONSE', occurredAt: '2026-12-10T12:00:00Z' })
    expect(availableActions(detail)).toContain('MARK_RESOLVED')
  })

  it('reuses one HTTP create key after an ambiguous failure and leaves the created ticket when upload fails', async () => {
      const detail = demoComplaints.detail('81')
    let createCalls = 0
    const request = vi.spyOn(apiClient, 'request').mockImplementation(async (path, options) => {
      if (path.startsWith('/shipments?')) return demoPage(demoShipments, 1, 10) as never
      if (path.startsWith('/complaints?')) return { items: [detail.ticket], page: 1, pageSize: 20, total: 1 } as never
      if (path === '/complaints/81') return detail as never
      if (path === '/complaints' && options?.method === 'POST') {
        if (++createCalls === 1) throw new ApiError('timeout', 'timeout')
        return detail.ticket as never
      }
      throw new ApiError('http', 'fixture validation', 422)
    })
    const user = userEvent.setup()
    mountRoutes('/app/khieu-nai?shipmentId=41')
    await user.type(await screen.findByLabelText('Mô tả khiếu nại'), 'Hàng giao quá hẹn')
    await user.click(screen.getByRole('button', { name: 'Gửi khiếu nại' }))
    expect(await screen.findByText(/Chưa thể xác nhận tạo khiếu nại/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Gửi khiếu nại' }))
    expect(await screen.findByText(/Đã lưu khiếu nại/)).toBeVisible()
    const keys = request.mock.calls.filter(([path]) => path === '/complaints').map(([, options]) => new Headers(options?.headers).get('Idempotency-Key'))
    expect(keys).toHaveLength(2)
    expect(keys[0]).toBeTruthy()
    expect(keys[0]).toBe(keys[1])
    const fileInput = await screen.findByLabelText('Tệp chứng từ') as HTMLInputElement
    await user.upload(fileInput, new File(['bytes'], 'proof.pdf', { type: 'application/pdf' }))
    expect(screen.getByRole('button', { name: 'Tải chứng từ lên' })).toBeEnabled()
    // jsdom does not mirror user-event's synthetic file list into native constraint validation.
    fireEvent.submit(fileInput.form!)
    expect(await screen.findByText('Chứng từ chưa được tải lên')).toBeVisible()
    expect(screen.getByRole('region', { name: 'Chi tiết khiếu nại' })).toBeVisible()
    expect(createCalls).toBe(2)
    expect(screen.queryByText(/Dữ liệu mô phỏng/)).not.toBeInTheDocument()
  })

  it('does not reveal one API session cache to another and renders empty and unauthorized states', async () => {
      const request = vi.spyOn(apiClient, 'request').mockResolvedValueOnce({ items: [], page: 1, pageSize: 20, total: 0 })
      .mockRejectedValueOnce(new ApiError('http', 'expired', 401))
    const view = mount(<ComplaintsPage />)
    expect(screen.getByText('Cần đăng nhập')).toBeVisible()
    expect(request).not.toHaveBeenCalled()
    view.replace(<ComplaintsPage session={session} />)
    expect(await screen.findByText('Bạn chưa có khiếu nại nào')).toBeVisible()
    view.replace(<ComplaintsPage session={{ ...session, sessionKey: 'session-2' }} />)
    expect(await screen.findByText(/Phiên đã hết hạn/)).toBeVisible()
    expect(screen.queryByText('Bạn chưa có khiếu nại nào')).not.toBeInTheDocument()
    expect(request).toHaveBeenCalledTimes(2)
  })
})

describe('Shop complaint routes', () => {
  beforeEach(() => {
    // jsdom has no native modal API. Focus and Escape are checked separately in Edge.
    const proto = HTMLDialogElement.prototype
    if ('showModal' in proto) return
    Object.defineProperty(proto, 'showModal', { configurable: true, value(this: HTMLDialogElement) { this.open = true } })
    return () => { Reflect.deleteProperty(proto, 'showModal') }
  })

  it('retains the query, status and pagination across detail and back', async () => {
    const user = userEvent.setup()
    const detail = demoComplaints.detail('84')
    const request = vi.spyOn(apiClient, 'request').mockImplementation(async path => {
      if (path === '/complaints/84') return detail as never
      return { items: [detail.ticket], total: 21, pageSize: 20, page: 2 } as never
    })
    const router = mountRoutes('/app/khieu-nai?q=hang&status=CLOSED&page=2')
    await user.click(await screen.findByRole('link', { name: /Khác/ }))
    expect(await screen.findByRole('heading', { name: 'Khác' })).toBeVisible()
    expect(screen.queryByRole('search')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Tệp chứng từ')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Nội dung bổ sung')).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/app/khieu-nai/84')
    await user.click(screen.getByRole('link', { name: 'Quay lại khiếu nại' }))
    expect(await screen.findByText('Trang 2 / 2')).toBeVisible()
    expect(screen.getByRole('searchbox')).toHaveValue('hang')
    expect(screen.getByLabelText('Trạng thái khiếu nại')).toHaveValue('CLOSED')
    expect(request.mock.lastCall?.[0]).toBe('/complaints?page=2&pageSize=20&q=hang&status=CLOSED')
  })

  it('distinguishes a filtered result from an empty account and guards a dirty form', async () => {
    const user = userEvent.setup()
    vi.spyOn(apiClient, 'request').mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 })
    const router = mountRoutes('/app/khieu-nai?q=missing')
    await user.click(await screen.findByRole('button', { name: 'Xóa bộ lọc' }))
    expect(await screen.findByText('Bạn chưa có khiếu nại nào')).toBeVisible()
    expect(screen.queryByRole('search')).not.toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Tạo khiếu nại đầu tiên' }))
    expect(router.state.location.pathname).toBe('/app/khieu-nai/tao-moi')
    await user.type(screen.getByLabelText('Mô tả khiếu nại'), 'Hàng hỏng')
    await user.click(screen.getByRole('link', { name: 'Hủy' }))
    expect(await screen.findByText('Rời trang tạo khiếu nại?')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Hủy' }))
    expect(screen.getByLabelText('Mô tả khiếu nại')).toHaveValue('Hàng hỏng')
    await user.click(screen.getByRole('link', { name: 'Quay lại khiếu nại' }))
    await user.click(await screen.findByRole('button', { name: 'Rời trang' }))
    expect(await screen.findByText('Bạn chưa có khiếu nại nào')).toBeVisible()
  })

  it('requires a reason to reopen the latest Shop resolution', async () => {
    const detail = demoComplaints.detail('81')
    detail.ticket.status = 'RESOLVED'
    detail.history.push({ ...detail.history[0]!, id: '123', actorType: 'ADMIN', eventType: 'RESOLVED',
      toStatus: 'RESOLVED', message: 'DEMO kết quả' })
    vi.spyOn(complaintService, 'detail').mockResolvedValue(detail)
    const decide = vi.spyOn(complaintService, 'decide').mockResolvedValue(detail)
    const user = userEvent.setup()
    mountRoutes('/app/khieu-nai/81')
    await user.click(await screen.findByText('Vấn đề vẫn chưa được giải quyết'))
    const submit = screen.getByRole('button', { name: 'Yêu cầu tiếp tục xử lý' })
    expect(submit).toBeDisabled()
    await user.type(screen.getByLabelText('Lý do cần tiếp tục xử lý'), 'DEMO thiếu căn cứ')
    await user.click(submit)
    expect(decide).toHaveBeenCalledWith('81', '123', 'REOPEN', 'DEMO thiếu căn cứ')
  })

  it('locks the submit button until the same single creation completes', async () => {
    const detail = demoComplaints.detail('81')
    let complete!: (ticket: typeof detail.ticket) => void
    const creation = new Promise<typeof detail.ticket>(resolve => { complete = resolve })
    vi.spyOn(complaintService, 'shipments').mockResolvedValue(demoPage(demoShipments, 1, 10))
    vi.spyOn(complaintService, 'detail').mockResolvedValue(detail)
    const create = vi.spyOn(complaintService, 'create').mockReturnValue(creation)
    const router = mountRoutes('/app/khieu-nai/tao-moi?shipmentId=41')
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Mô tả khiếu nại'), 'Hàng giao chậm')
    const form = screen.getByLabelText('Mô tả khiếu nại').closest('form')!
    fireEvent.submit(form)
    fireEvent.submit(form)
    expect(await screen.findByRole('button', { name: 'Đang gửi…' })).toBeDisabled()
    expect(create).toHaveBeenCalledTimes(1)
    complete(detail.ticket)
    expect(await screen.findByText('Đã lưu khiếu nại')).toBeVisible()
    expect(router.state.location.pathname).toBe('/app/khieu-nai/81')
    expect(router.state.location.search).toBe('')
  })

  it('shows loading and retry on a failed detail without offering write actions', async () => {
    const data = demoComplaints.detail('82')
    vi.spyOn(complaintService, 'detail').mockRejectedValueOnce(new ApiError('http', 'denied', 403)).mockResolvedValueOnce(data)
    mountRoutes('/app/khieu-nai/82')
    expect(screen.getByText('Đang tải')).toBeVisible()
    expect(await screen.findByText(/Bạn không có quyền/)).toBeVisible()
    expect(screen.queryByLabelText('Tệp chứng từ')).not.toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(await screen.findByLabelText('Nội dung bổ sung')).toBeVisible()
    expect(screen.getByLabelText('Tệp chứng từ')).toBeVisible()
  })

  it('rejects a malformed direct link before requesting private data', () => {
    const request = vi.spyOn(apiClient, 'request')
    mountRoutes('/app/khieu-nai/invalid')
    expect(screen.getByText('Mã khiếu nại không hợp lệ')).toBeVisible()
    expect(request).not.toHaveBeenCalled()
  })
})

const proof = (name: string) => new File(['pdf'], name + '.pdf', { type: 'application/pdf' })

it('validates the attachment queue and skips a committed file after a lost response', async () => {
  const files = Array.from({ length: 6 }, (_, i) => proof(String(i)))
  const batch = selectFiles([], [files[0]!, ...files, new File(['x'], 'bad.exe')])
  expect(batch.files).toHaveLength(5)
  expect(batch.errors).toHaveLength(3)
  const upload = vi.spyOn(complaintService, 'upload')
  const result = await uploadBatch('81', [files[0]!], [{ fileName: '0.pdf', fileSizeBytes: '3' } as Evidence], vi.fn())
  expect(upload).not.toHaveBeenCalled()
  expect(result.sent).toEqual(['0.pdf'])
})

it('requires shipment and description and retries only failed uploads, never the ticket', async () => {
  const detail = demoComplaints.detail('81')
  detail.ticket.status = 'OPEN'
  const user = userEvent.setup()
  vi.spyOn(complaintService, 'shipments').mockResolvedValue(demoPage(demoShipments, 1, 10))
  vi.spyOn(complaintService, 'detail').mockResolvedValue(detail)
  const create = vi.spyOn(complaintService, 'create').mockRejectedValueOnce(new Error('timeout')).mockResolvedValue(detail.ticket)
  const upload = vi.spyOn(complaintService, 'upload').mockResolvedValueOnce({} as Evidence)
    .mockRejectedValueOnce(new Error('timeout')).mockResolvedValue({} as Evidence)
  mountRoutes('/app/khieu-nai/tao-moi')
  const submit = screen.getByRole('button', { name: 'Gửi khiếu nại' })
  expect(submit).toBeDisabled()
  await user.type(screen.getByLabelText('Mô tả khiếu nại'), 'Giao hàng chậm')
  expect(submit).toBeDisabled()
  await user.selectOptions(screen.getByLabelText('Vận đơn'), '41')
  await user.upload(screen.getByLabelText('Chọn chứng từ'), [proof('a'), proof('b'), proof('c')])
  await user.click(screen.getByLabelText('Xóa c.pdf'))
  expect(screen.getByText('2/5 tệp')).toBeVisible()
  await user.click(submit)
  expect(await screen.findByText(/Chưa thể xác nhận tạo khiếu nại/)).toBeVisible()
  expect(upload).not.toHaveBeenCalled()
  await user.click(submit)
  expect(await screen.findByText(/Chưa xác nhận tải lên b.pdf/)).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Thử lại các tệp lỗi' }))
  expect(await screen.findByText('Đã tải lên: a.pdf, b.pdf')).toBeVisible()
  expect(upload.mock.calls.map(([id, file]) => [id, file.name])).toEqual([['81', 'a.pdf'], ['81', 'b.pdf'], ['81', 'b.pdf']])
  expect(create).toHaveBeenCalledTimes(2)
})

it.each([
  ['OPEN', '#DBEAFE', '#1D4ED8'], ['IN_REVIEW', '#E0E7FF', '#4338CA'],
  ['WAITING_CUSTOMER', '#FEF3C7', '#92400E'], ['WAITING_CARRIER', '#FFEDD5', '#C2410C'],
  ['RESOLVED', '#DCFCE7', '#15803D'], ['REJECTED', '#FEE2E2', '#B91C1C'],
  ['CLOSED', '#E2E8F0', '#475569'], ['NOT_SENT', '#F1F5F9', '#475569'],
  ['SENT', '#DCFCE7', '#15803D'], ['FAILED', '#FEE2E2', '#B91C1C'],
  ['UNKNOWN', '#FEF3C7', '#92400E'], ['PENDING', '#DBEAFE', '#1D4ED8'],
  ['SUCCESS', '#DCFCE7', '#15803D'],
] as const)('matches the label and timeline dot palette for %s', (status, bg, fg) => {
  render(<StatusMark status={status} label={status} />)
  const badge = screen.getByText(status)
  expect(badge).toHaveStyle({ backgroundColor: bg, color: fg })
  expect(badge.firstElementChild).toHaveStyle({ backgroundColor: fg })
})

it('orders tied events by audit ID, uses Vietnam time and keeps rejection distinct from reopening', () => {
  const base = demoComplaints.detail('81').history[0]!
  const time = '2026-12-20T17:44:00Z'
  const rows = [
    { ...base, id: '10', occurredAt: time, eventType: 'CLOSED', message: null },
    { ...base, id: '9', occurredAt: time, eventType: 'REJECTED', message: 'DEMO căn cứ' },
    { ...base, id: '8', occurredAt: time, eventType: 'SHOP_REOPENED', message: 'DEMO yêu cầu' },
  ]
  const { container } = render(<ComplaintHistory history={rows} admin />)
  expect(Array.from(container.querySelectorAll('li strong'), el => el.textContent)).toEqual([
    'Shop yêu cầu xử lý lại', 'Từ chối khiếu nại', 'Đóng khiếu nại',
  ])
  expect(screen.getAllByText('00:44 · 21/12/2026')).toHaveLength(3)
  expect(rows[0]?.id).toBe('10')
})

it('shows the rejection basis on the closed Shop ticket without decision controls', async () => {
  const detail = demoComplaints.detail('81')
  detail.ticket.status = 'CLOSED'
  detail.history.push({ ...detail.history[0]!, id: '90', eventType: 'REJECTED', message: 'DEMO căn cứ từ chối' },
    { ...detail.history[0]!, id: '91', eventType: 'CLOSED', message: null })
  vi.spyOn(complaintService, 'detail').mockResolvedValue(detail)
  mountRoutes('/app/khieu-nai/81')
  expect(await screen.findByRole('heading', { name: 'Từ chối khiếu nại' })).toBeVisible()
  expect(screen.getAllByText('DEMO căn cứ từ chối').length).toBeGreaterThan(0)
  expect(screen.queryByText('Đã được giải quyết')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Tệp chứng từ')).not.toBeInTheDocument()
})
