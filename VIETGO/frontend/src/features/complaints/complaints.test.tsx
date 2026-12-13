import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, apiClient } from '@/services/api-client'
import { availableActions } from '../admin/complaint-actions'
import { ComplaintsPage } from './ComplaintsPage'
import { demoComplaints, demoPage, demoShipments } from './demo'
import { complaintService } from './service'
import { finishAttempt, reserveAttempt, validDbId, validateEvidence } from './submission'
import type { ComplaintInput } from './types'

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
    mount(<ComplaintsPage session={session} />, '/app/khieu-nai?shipmentId=41')
    await user.type(screen.getByLabelText('Mô tả khiếu nại'), 'Hàng giao quá hẹn')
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
    expect(await screen.findByText('Không có khiếu nại')).toBeVisible()
    view.replace(<ComplaintsPage session={{ ...session, sessionKey: 'session-2' }} />)
    expect(await screen.findByText(/Phiên đã hết hạn/)).toBeVisible()
    expect(screen.queryByText('Không có khiếu nại')).not.toBeInTheDocument()
    expect(request).toHaveBeenCalledTimes(2)
  })
})
