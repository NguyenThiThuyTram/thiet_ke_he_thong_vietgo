import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SessionContext } from '@/features/auth/session'
import { testCatalog } from '@/features/quotes/address-catalog.test-data'
import { readConfirmation } from './booking-confirmation'
import { CreateShipmentPage } from './ShipmentRoutes'
import { createPreviewQuote, makePreviewShipment } from './shipment.fixtures'
import type { BookingInput, BookingStatus, ShipmentDetail } from './shipment.types'

const rollout = vi.hoisted(() => ({ enabled: true }))
vi.mock('@/config/env', async importOriginal => {
  const config = await importOriginal<typeof import('@/config/env')>()
  return { ...config, env: { ...config.env, get ghnSandboxBookingEnabled() { return rollout.enabled } } }
})

const path = '/app/tao-van-don'
const scope = 'api:11'

function mount(entry = path) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  return render(<QueryClientProvider client={queryClient}>
    <SessionContext.Provider value={{ session: { accessToken: 'synthetic-session', expiresAt: Date.now() + 900_000,
      user: { id: '11', fullName: 'Test user', email: 'user@example.invalid', phone: null, role: 'USER' } }, loading: false,
    login: vi.fn(), logout: vi.fn() }}>
      <MemoryRouter initialEntries={[entry]}><Routes>
        <Route path={path} element={<CreateShipmentPage />} />
        <Route path="/app/van-don/901" element={<><h1>Chi tiết vận đơn 901</h1><Link to={path}>Mở xác nhận đã lưu</Link></>} />
        <Route path="/app/van-don" element={<><h1>Danh sách vận đơn</h1><Link to={path}>Mở xác nhận đã lưu</Link></>} />
      </Routes></MemoryRouter>
    </SessionContext.Provider>
  </QueryClientProvider>)
}

function apiDouble(initialStatus: BookingStatus = 'SUCCESS') {
  const quote = createPreviewQuote('success', Date.now())
  quote.result.attempts.forEach(attempt => { attempt.isMock = false })
  quote.input.receiver = { ...quote.input.receiver, provinceCode: '01', wardCode: '00001' }
  const rate = quote.result.rates[0]!
  rate.etaMinDays = null
  rate.etaMaxDays = null
  const requests = { bookings: [] as BookingInput[], quotes: [] as unknown[], details: [] as string[] }
  const control = { loseResponse: false, omitCarrierCode: false, status: initialStatus }
  let saved: ShipmentDetail | undefined
  vi.stubGlobal('fetch', vi.fn(async (input: URL | string, init?: RequestInit) => {
    const { pathname } = new URL(String(input))
    if (pathname.endsWith('/address-catalog/provinces')) return Response.json({ revision: '1', provinces: testCatalog.provinces, environment: 'SANDBOX' })
    if (pathname.endsWith('/address-catalog/wards')) {
      const province = new URL(String(input)).searchParams.get('provinceCode')
      return Response.json({ revision: '1', wards: testCatalog.wards.filter(w => w.provinceCode === province) })
    }
    if (pathname.endsWith('/repeatbox/occurrences/42')) return Response.json({ id: '42', status: 'DRAFT_READY', shipmentId: null, draft: quote.input })
    if (pathname === '/api/v1/quotes' && init?.method === 'POST') {
      requests.quotes.push(JSON.parse(String(init.body)))
      return Response.json(quote.result, { status: 201 })
    }
    if (pathname === '/api/v1/shipments/bookings' && init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as BookingInput
      requests.bookings.push(body)
      if (saved) {
        expect(body.bookingKey).toBe(saved.bookingKey)
        return Response.json(saved, { status: 200 })
      }
      saved = makePreviewShipment({ quote, rate, id: '901', status: control.status, createdAt: new Date().toISOString(), bookingKey: body.bookingKey })
      if (control.status === 'FAILED') saved.bookingAttempts[0]!.errorCode = 'PHONE_INVALID'
      if (control.loseResponse) throw new TypeError('synthetic lost response')
      if (control.omitCarrierCode) return Response.json({ ...saved, carrierTrackingCode: null }, { status: 201 })
      return Response.json(saved, { status: control.status === 'SUCCESS' ? 201 : control.status === 'FAILED' ? 200 : 202 })
    }
    if (pathname === '/api/v1/shipments/901' && (!init?.method || init.method === 'GET') && saved) {
      requests.details.push(pathname)
      if (saved.bookingStatus !== control.status) {
        saved = makePreviewShipment({ quote, rate, id: saved.id, status: control.status, createdAt: saved.createdAt, bookingKey: saved.bookingKey })
      }
      return Response.json(saved)
    }
    throw new Error(`Unexpected test request ${pathname}`)
  }))
  return { quote, rate, control, requests }
}

async function fillQuote(quote: ReturnType<typeof apiDouble>['quote']) {
  await waitFor(() => expect(screen.getByRole('button', { name: 'Lấy báo giá mới' })).toBeEnabled())
  function fill(id: string, value: string | number) {
    fireEvent.change(document.getElementById(id)!, { target: { value: String(value) } })
  }
  for (const side of ['sender', 'receiver'] as const) {
    const contact = quote.input[side]
    for (const field of ['name', 'phone', 'address'] as const) fill(`${side}.${field}`, contact[field])
    fill(`${side}.province`, contact.provinceCode)
    await waitFor(() => expect(document.getElementById(`${side}.ward`)).toBeEnabled())
    fill(`${side}.ward`, contact.wardCode)
  }
  fill('parcel.description', quote.input.parcel.description!)
  for (const field of ['weightGrams', 'lengthCm', 'widthCm', 'heightCm'] as const) fill(`parcel.${field}`, quote.input.parcel[field]!)
}

async function selectQuote() {
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
  const service = await screen.findByRole('heading', { name: 'GHN · Giao hàng tiêu chuẩn' })
  await user.click(within(service.closest('tr')!).getByRole('button', { name: 'Chọn dịch vụ' }))
  return user
}

beforeEach(() => { sessionStorage.clear(); rollout.enabled = true })
afterEach(() => { onlineManager.setOnline(true); vi.unstubAllGlobals(); vi.restoreAllMocks() })

it('restores the selected GHN draft after reload and offers both success destinations from the real entry point', async () => {
  const { quote, requests } = apiDouble()
  const view = mount()
  await fillQuote(quote)
  const user = await selectQuote()
  expect(screen.getByRole('heading', { name: 'Kiểm tra và xác nhận' })).toBeInTheDocument()
  expect(screen.getByText('Phường Thủ Đức, Synthetic A')).toBeInTheDocument()
  expect(screen.getByText('Dài 24 · Rộng 15 · Cao 10 (cm)')).toBeInTheDocument()
  expect(screen.getByText('Hiệu lực đến')).toBeInTheDocument()
  const draft = readConfirmation(scope, quote.result.id)
  expect(draft?.phase).toBe('draft')
  view.unmount()

  mount()
  expect(readConfirmation(scope, quote.result.id)?.input).toEqual(draft?.input)
  await user.dblClick(screen.getByRole('button', { name: 'Xác nhận tạo vận đơn' }))
  expect(await screen.findByText('Tạo vận đơn thành công', { selector: 'strong' })).toBeInTheDocument()
  expect(screen.getByText('VG-MH-901')).toBeInTheDocument()
  expect(screen.getByText('GHN-MH-901')).toBeInTheDocument()
  expect(screen.getByText('35.000 đ')).toBeInTheDocument()
  expect(screen.getByText('36.000 đ')).toBeInTheDocument()
  expect(requests.bookings).toEqual([draft?.input])

  await user.click(screen.getByRole('button', { name: 'Xem chi tiết' }))
  expect(screen.getByRole('heading', { name: 'Chi tiết vận đơn 901' })).toBeInTheDocument()
  await user.click(screen.getByRole('link', { name: 'Mở xác nhận đã lưu' }))
  await user.click(await screen.findByRole('button', { name: 'Tạo đơn mới' }))
  expect(screen.getByRole('heading', { name: 'So sánh giá vận chuyển' })).toBeInTheDocument()
  expect(document.getElementById('sender.name')).toHaveValue('')
  expect(requests.bookings).toHaveLength(1)
})

it.each(['expired rate', 'capability off'])('uses the original key only on requested recovery after a lost response with %s', async scenario => {
  const { quote, rate, control, requests } = apiDouble('UNKNOWN')
  control.loseResponse = true
  const view = mount()
  await fillQuote(quote)
  const user = await selectQuote()
  onlineManager.setOnline(false)
  await user.click(screen.getByRole('button', { name: 'Xác nhận tạo vận đơn' }))
  expect(await screen.findByText(/Mất kết nối trước khi nhận được kết quả/)).toBeInTheDocument()
  onlineManager.setOnline(true)
  const sent = readConfirmation(scope, quote.result.id)
  expect(sent?.phase).toBe('sent')
  await user.click(screen.getByRole('button', { name: 'Về danh sách vận đơn' }))
  expect(screen.getByRole('heading', { name: 'Danh sách vận đơn' })).toBeInTheDocument()
  view.unmount()

  if (scenario === 'expired rate') vi.spyOn(Date, 'now').mockReturnValue(Date.parse(rate.expiresAt!) + 1_000)
  else rollout.enabled = false
  mount()
  expect(requests.bookings).toEqual([sent?.input])
  await user.click(screen.getByRole('button', { name: 'Gửi lại cùng yêu cầu' }))
  expect(await screen.findByText('Đang xác minh kết quả tạo vận đơn', { selector: 'strong' })).toBeInTheDocument()
  expect(requests.bookings).toEqual([sent?.input, sent?.input])
  await user.click(screen.getByRole('button', { name: 'Tải lại trạng thái' }))
  await waitFor(() => expect(requests.details.length).toBeGreaterThan(0))
  expect(screen.queryByRole('button', { name: 'Gửi lại cùng yêu cầu' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Tạo đơn mới' })).not.toBeInTheDocument()
  expect(requests.bookings).toHaveLength(2)
})

it('keeps the occurrence binding and reads an existing PENDING shipment after reload without creating again', async () => {
  const { quote, control, requests } = apiDouble('PENDING')
  const entry = `${path}?occurrenceId=42`
  const view = mount(entry)
  await waitFor(() => expect(screen.getByRole('button', { name: 'Lấy báo giá mới' })).toBeEnabled())
  const user = await selectQuote()
  await user.click(screen.getByRole('button', { name: 'Xác nhận tạo vận đơn' }))
  expect(await screen.findByText('Đang xử lý yêu cầu', { selector: 'strong' })).toBeInTheDocument()
  expect(requests.quotes[0]).toMatchObject({ occurrenceId: '42' })
  expect(requests.bookings).toEqual([expect.objectContaining({ rateId: '31', occurrenceId: '42' })])
  expect(readConfirmation(scope, quote.result.id)?.shipmentId).toBe('901')
  view.unmount()

  control.status = 'SUCCESS'
  rollout.enabled = false
  mount(entry)
  expect(await screen.findByText('GHN-MH-901')).toBeInTheDocument()
  expect(requests.bookings).toHaveLength(1)
  await user.click(screen.getByRole('button', { name: 'Tạo đơn mới' }))
  expect(screen.queryByText('Báo giá cho kỳ RepeatBox')).not.toBeInTheDocument()
  expect(document.getElementById('sender.name')).toHaveValue('')
})

it('shows a safe rejection reason and returns to the quote with editable inputs', async () => {
  const { quote, requests } = apiDouble('FAILED')
  mount()
  await fillQuote(quote)
  const user = await selectQuote()
  await user.click(screen.getByRole('button', { name: 'Xác nhận tạo vận đơn' }))
  expect(await screen.findByText(/GHN từ chối số điện thoại/)).toBeInTheDocument()
  expect(screen.queryByText('PHONE_INVALID')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Về báo giá' }))
  expect(document.getElementById('sender.name')).toHaveValue(quote.input.sender.name)
  expect(screen.queryByRole('button', { name: 'Chọn dịch vụ' })).not.toBeInTheDocument()
  expect(requests.bookings).toHaveLength(1)
})

it('does not show success on a booking response without a carrier code', async () => {
  const { quote, control, requests } = apiDouble()
  control.omitCarrierCode = true
  mount()
  await fillQuote(quote)
  const user = await selectQuote()
  await user.click(screen.getByRole('button', { name: 'Xác nhận tạo vận đơn' }))
  expect(await screen.findByRole('button', { name: 'Gửi lại cùng yêu cầu' })).toBeInTheDocument()
  expect(screen.queryByText('Tạo vận đơn thành công', { selector: 'strong' })).not.toBeInTheDocument()
  expect(requests.bookings).toHaveLength(1)
})
