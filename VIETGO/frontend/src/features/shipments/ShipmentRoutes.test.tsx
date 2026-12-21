import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SessionContext } from '@/features/auth/session'
import { testCatalog } from '@/features/quotes/address-catalog.test-data'
import { readConfirmation, saveConfirmation } from './booking-confirmation'
import { CreateShipmentEntry, CreateShipmentPage, ShipmentBookingResultPage } from './ShipmentRoutes'
import { createPreviewQuote, makePreviewShipment } from './shipment.fixtures'
import type { BookingInput, BookingStatus, ShipmentDetail } from './shipment.types'

const rollout = vi.hoisted(() => ({ enabled: true }))
vi.mock('@/config/env', async importOriginal => {
  const config = await importOriginal<typeof import('@/config/env')>()
  return { ...config, env: { ...config.env, get ghnSandboxBookingEnabled() { return rollout.enabled } } }
})

const path = '/app/tao-van-don'
const choosePath = `${path}/chon-dich-vu`
const reviewPath = `${path}/xac-nhan`
const resultPath = `${path}/ket-qua/901`
const scope = 'api:11'
const handoffKey = `vietgo:booking-handoff:${scope}:quote:21`
const occurrenceLinkKey = `vietgo:booking-handoff:${scope}:occurrence:42`

function HistoryControls() {
  const navigate = useNavigate()
  const location = useLocation()
  return <nav>
    <Link to={path}>Tạo vận đơn</Link><Link to="/app">Tổng quan</Link>
    <button onClick={() => void navigate(-1)}>Back</button><button onClick={() => void navigate(1)}>Forward</button>
    <output data-testid="location">{location.pathname + location.search}</output>
  </nav>
}

const currentUrl = () => screen.getByTestId('location').textContent!

function expectStep(name: string) {
  expect(within(screen.getByRole('list', { name: 'Các bước tạo vận đơn' })).getByText(name).closest('li'))
    .toHaveAttribute('aria-current', 'step')
}

function mount(entry = path) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  return render(<QueryClientProvider client={queryClient}>
    <SessionContext.Provider value={{ session: { accessToken: 'synthetic-session', expiresAt: Date.now() + 900_000,
      user: { id: '11', fullName: 'Test user', email: 'user@example.invalid', phone: null, role: 'USER' } }, loading: false,
    login: vi.fn(), logout: vi.fn() }}>
      <MemoryRouter initialEntries={[entry]}>
        <HistoryControls />
        <Routes>
          <Route path={path} element={<CreateShipmentEntry />} />
          <Route path={choosePath} element={<CreateShipmentPage step="select" />} />
          <Route path={reviewPath} element={<CreateShipmentPage step="review" />} />
          <Route path={`${path}/ket-qua/:shipmentId`} element={<ShipmentBookingResultPage />} />
          <Route path="/app/van-don/901" element={<h1>Chi tiết vận đơn 901</h1>} />
          <Route path="/app/van-don" element={<h1>Danh sách vận đơn</h1>} />
          <Route path="/app" element={<h1>Tổng quan</h1>} />
        </Routes>
      </MemoryRouter>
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
  const control = {
    loseResponse: false, omitCarrierCode: false, status: initialStatus,
    confirmedEtaExpectedAt: null as string | null,
    detailOverride: {} as Partial<ShipmentDetail>, waitForBookingResponse: undefined as Promise<void> | undefined,
    detailError: undefined as number | undefined,
  }
  const shipments = new Map<string, { shipment: ShipmentDetail; occurrenceId?: string }>()
  const quotes = new Map<string, typeof quote>()
  vi.stubGlobal('fetch', vi.fn(async (input: URL | string, init?: RequestInit) => {
    const { pathname } = new URL(String(input))
    if (pathname.endsWith('/address-catalog/provinces')) return Response.json({ revision: '1', provinces: testCatalog.provinces, environment: 'SANDBOX' })
    if (pathname.endsWith('/address-catalog/wards')) {
      const province = new URL(String(input)).searchParams.get('provinceCode')
      return Response.json({ revision: '1', wards: testCatalog.wards.filter(w => w.provinceCode === province) })
    }
    if (pathname.endsWith('/repeatbox/occurrences/42')) {
      const created = [...shipments.values()].find(row => row.occurrenceId === '42' && row.shipment.bookingStatus === 'SUCCESS')
      return Response.json({ id: '42', status: created ? 'SHIPMENT_CREATED' : 'DRAFT_READY', shipmentId: created?.shipment.id ?? null, draft: quote.input })
    }
    if (pathname === '/api/v1/quotes' && init?.method === 'POST') {
      requests.quotes.push(JSON.parse(String(init.body)))
      const current = structuredClone(quote)
      const offset = requests.quotes.length - 1
      current.result.id = String(Number(quote.result.id) + offset)
      current.result.rates.forEach(value => { value.id = String(Number(value.id) + offset * 10) })
      quotes.set(current.result.rates[0]!.id, current)
      return Response.json(current.result, { status: 201 })
    }
    if (pathname === '/api/v1/shipments/bookings' && init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as BookingInput
      requests.bookings.push(body)
      const prior = [...shipments.values()].find(row => row.shipment.bookingKey === body.bookingKey)
      if (prior) return Response.json(prior.shipment, { status: 200 })
      await control.waitForBookingResponse
      const current = quotes.get(body.rateId) ?? quote
      const saved = makePreviewShipment({ quote: current, rate: current.result.rates[0]!, id: String(901 + shipments.size), status: control.status,
        createdAt: new Date().toISOString(), bookingKey: body.bookingKey })
      if (saved.bookingStatus === 'SUCCESS') saved.confirmedEtaExpectedAt = control.confirmedEtaExpectedAt
      if (control.status === 'FAILED') Object.assign(saved.bookingAttempts[0]!, {
        errorCode: 'PHONE_INVALID', apiDiagnostic: { httpStatus: 400, responseCode: 400 },
      })
      shipments.set(saved.id, { shipment: saved, occurrenceId: body.occurrenceId })
      if (control.loseResponse) throw new TypeError('synthetic lost response')
      if (control.omitCarrierCode) return Response.json({ ...saved, carrierTrackingCode: null }, { status: 201 })
      return Response.json(saved, { status: control.status === 'SUCCESS' ? 201 : control.status === 'FAILED' ? 200 : 202 })
    }
    const saved = shipments.get(pathname.split('/').at(-1)!)
    if (pathname.startsWith('/api/v1/shipments/') && (!init?.method || init.method === 'GET')) {
      requests.details.push(pathname)
      if (control.detailError || !saved) {
        const status = control.detailError ?? 404
        return Response.json({ error: { code: status === 403 ? 'FORBIDDEN' : 'NOT_FOUND' } }, { status })
      }
      if (saved.shipment.bookingStatus !== control.status) {
        const current = quotes.get(saved.shipment.rateId) ?? quote
        saved.shipment = makePreviewShipment({ quote: current, rate: current.result.rates[0]!, id: saved.shipment.id, status: control.status,
          createdAt: saved.shipment.createdAt, bookingKey: saved.shipment.bookingKey })
      }
      return Response.json({ ...saved.shipment, ...control.detailOverride })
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
  await screen.findByRole('heading', { name: 'Kiểm tra và xác nhận' })
  return user
}

beforeEach(() => { sessionStorage.clear(); rollout.enabled = true })
afterEach(() => { onlineManager.setOnline(true); vi.unstubAllGlobals(); vi.restoreAllMocks() })

it.each(['Xem chi tiết', 'Danh sách vận đơn', 'Tổng quan', 'Tạo đơn mới'])('opens a new quote after success via %s', async destination => {
  const { quote, rate, control, requests } = apiDouble()
  rate.etaExpectedAt = '2033-05-05T18:30:00Z'
  control.confirmedEtaExpectedAt = '2033-05-06T18:30:00Z'
  const view = mount()
  await screen.findByRole('heading', { name: 'So sánh giá vận chuyển' })
  expect(currentUrl()).toBe(choosePath)
  expectStep('Chọn dịch vụ')
  await fillQuote(quote)
  const user = await selectQuote()
  expect(screen.getByRole('heading', { name: 'Kiểm tra và xác nhận' })).toBeInTheDocument()
  expect(screen.getByText('Phường Thủ Đức, Synthetic A')).toBeInTheDocument()
  expect(screen.getByText('Dài 24 · Rộng 15 · Cao 10 (cm)')).toBeInTheDocument()
  expect(screen.getByText('Hiệu lực đến')).toBeInTheDocument()
  expect(screen.getByText('Dự kiến giao').nextElementSibling).toHaveTextContent(/^01:30 6\/5\/33$/)
  const draft = readConfirmation(scope, quote.result.id)
  expect(draft?.phase).toBe('draft')
  const reviewUrl = `${reviewPath}?quoteId=${quote.result.id}`
  expect(currentUrl()).toBe(reviewUrl)
  expectStep('Kiểm tra và xác nhận')
  view.unmount()

  mount(reviewUrl)
  expect(readConfirmation(scope, quote.result.id)?.input).toEqual(draft?.input)
  await user.dblClick(screen.getByRole('button', { name: 'Xác nhận tạo vận đơn' }))
  expect(await screen.findByText('Tạo vận đơn thành công', { selector: 'strong' })).toBeInTheDocument()
  expect(screen.getByText('VG-MH-901')).toBeInTheDocument()
  expect(screen.getByText('GHN-MH-901')).toBeInTheDocument()
  expect(screen.getByText('35.000 đ')).toBeInTheDocument()
  expect(screen.getByText('36.000 đ')).toBeInTheDocument()
  expect(screen.getByText('Dự kiến giao').nextElementSibling).toHaveTextContent(/^01:30 7\/5\/33$/)
  expect(requests.bookings).toEqual([draft?.input])
  expect(sessionStorage.getItem(handoffKey)).toBeNull()
  expect(currentUrl()).toBe(resultPath)
  expectStep('Kết quả')

  await user.click(screen.getByRole(destination === 'Tổng quan' ? 'link' : 'button', { name: destination }))
  if (destination !== 'Tạo đơn mới') {
    const heading = destination === 'Xem chi tiết' ? 'Chi tiết vận đơn 901' : destination
    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Tạo vận đơn' }))
  }
  expect(screen.getByRole('heading', { name: 'So sánh giá vận chuyển' })).toBeInTheDocument()
  expect(currentUrl()).toBe(choosePath)
  expect(document.getElementById('sender.name')).toHaveValue('')
  expect(requests.bookings).toHaveLength(1)
})

it('clears a confirmed booking that finishes after the user leaves the create route', async () => {
  const { quote, control, requests } = apiDouble()
  let finishBooking!: () => void
  control.waitForBookingResponse = new Promise<void>(resolve => { finishBooking = resolve })
  mount()
  await fillQuote(quote)
  const user = await selectQuote()
  await user.click(screen.getByRole('button', { name: 'Xác nhận tạo vận đơn' }))
  await waitFor(() => expect(requests.bookings).toHaveLength(1))
  await user.click(screen.getByRole('link', { name: 'Tổng quan' }))
  expect(sessionStorage.getItem(handoffKey)).not.toBeNull()

  finishBooking()
  await waitFor(() => expect(sessionStorage.getItem(handoffKey)).toBeNull())
  expect(currentUrl()).toBe('/app')
  await user.click(screen.getByRole('link', { name: 'Tạo vận đơn' }))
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
  const recoveryUrl = currentUrl()
  expect(recoveryUrl).toBe(`${reviewPath}?quoteId=${quote.result.id}`)
  await user.click(screen.getByRole('button', { name: 'Về danh sách vận đơn' }))
  expect(screen.getByRole('heading', { name: 'Danh sách vận đơn' })).toBeInTheDocument()
  view.unmount()

  if (scenario === 'expired rate') vi.spyOn(Date, 'now').mockReturnValue(Date.parse(rate.expiresAt!) + 1_000)
  else rollout.enabled = false
  mount(recoveryUrl)
  expect(requests.bookings).toEqual([sent?.input])
  await user.click(screen.getByRole('button', { name: 'Gửi lại cùng yêu cầu' }))
  expect(await screen.findByText('Đang xác minh kết quả tạo vận đơn', { selector: 'strong' })).toBeInTheDocument()
  expect(requests.bookings).toEqual([sent?.input, sent?.input])
  await user.click(screen.getByRole('button', { name: 'Tải lại trạng thái' }))
  await waitFor(() => expect(requests.details.length).toBeGreaterThan(0))
  expect(screen.queryByRole('button', { name: 'Gửi lại cùng yêu cầu' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Tạo đơn mới' })).toBeInTheDocument()
  expect(requests.bookings).toHaveLength(2)
  expect(sessionStorage.getItem(handoffKey)).not.toBeNull()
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
  expect(sessionStorage.getItem(occurrenceLinkKey)).toBe(quote.result.id)
  const handoff = sessionStorage.getItem(handoffKey)
  expect(handoff).not.toBeNull()
  const selection = JSON.parse(handoff!)
  const otherOccurrenceKey = `vietgo:booking-handoff:${scope}:quote:99`
  const otherOccurrence = JSON.stringify({ ...selection, quoteId: '99', result: { ...selection.result, id: '99' }, input: { ...selection.input, occurrenceId: '43' } })
  sessionStorage.setItem(otherOccurrenceKey, otherOccurrence)
  view.unmount()

  rollout.enabled = false
  const recovery = mount(entry)
  expect(await screen.findByRole('link', { name: 'Mở yêu cầu của kỳ gửi' })).toHaveAttribute('href', resultPath)
  expect(screen.queryByRole('button', { name: 'Lấy báo giá mới' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('link', { name: 'Mở yêu cầu của kỳ gửi' }))
  expect(await screen.findByText('Đang xử lý yêu cầu', { selector: 'strong' })).toBeInTheDocument()
  control.status = 'SUCCESS'
  await user.click(screen.getByRole('button', { name: 'Tải lại trạng thái' }))
  expect(await screen.findByText('GHN-MH-901')).toBeInTheDocument()
  expect(sessionStorage.getItem(handoffKey)).toBeNull()
  expect(sessionStorage.getItem(occurrenceLinkKey)).toBeNull()
  expect(sessionStorage.getItem(otherOccurrenceKey)).toBe(otherOccurrence)
  expect(requests.bookings).toHaveLength(1)
  await user.click(screen.getByRole('button', { name: 'Tạo đơn mới' }))
  expect(screen.queryByText('Báo giá cho kỳ RepeatBox')).not.toBeInTheDocument()
  expect(document.getElementById('sender.name')).toHaveValue('')
  recovery.unmount()

  mount(entry)
  expect(await screen.findByText('Kỳ gửi đã có vận đơn')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Xem vận đơn' })).toHaveAttribute('href', resultPath)
  expect(requests.bookings).toHaveLength(1)
})

it.each([
  { rateId: '999' },
  { carrierTrackingCode: null },
])('keeps the handoff when a refreshed SUCCESS cannot verify the booking (%j)', async detailOverride => {
  const { quote, control, requests } = apiDouble('UNKNOWN')
  mount()
  await fillQuote(quote)
  const user = await selectQuote()
  await user.click(screen.getByRole('button', { name: 'Xác nhận tạo vận đơn' }))
  expect(await screen.findByText('Đang xác minh kết quả tạo vận đơn', { selector: 'strong' })).toBeInTheDocument()
  const handoff = sessionStorage.getItem(handoffKey)
  expect(handoff).not.toBeNull()

  control.status = 'SUCCESS'
  control.detailOverride = detailOverride
  const previousChecks = requests.details.length
  await user.click(screen.getByRole('button', { name: 'Tải lại trạng thái' }))
  await waitFor(() => expect(requests.details).toHaveLength(previousChecks + 1))
  const refresh = screen.getByRole('button', { name: 'Tải lại trạng thái' })
  await waitFor(() => expect(refresh).toBeEnabled())
  expect(screen.queryByText('Tạo vận đơn thành công', { selector: 'strong' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Tạo đơn mới' })).toBeInTheDocument()
  expect(sessionStorage.getItem(handoffKey)).toBe(handoff)

  control.detailOverride = {}
  await user.click(refresh)
  expect(await screen.findByText('Tạo vận đơn thành công', { selector: 'strong' })).toBeInTheDocument()
  expect(sessionStorage.getItem(handoffKey)).toBeNull()
  expect(requests.bookings).toHaveLength(1)
})

it('preserves a newer handoff and occurrence link when an earlier shipment reaches SUCCESS', async () => {
  const { control, requests } = apiDouble('PENDING')
  mount(`${path}?occurrenceId=42`)
  await waitFor(() => expect(screen.getByRole('button', { name: 'Lấy báo giá mới' })).toBeEnabled())
  const user = await selectQuote()
  await user.click(screen.getByRole('button', { name: 'Xác nhận tạo vận đơn' }))
  expect(await screen.findByText('Đang xử lý yêu cầu', { selector: 'strong' })).toBeInTheDocument()
  const handoff = JSON.parse(sessionStorage.getItem(handoffKey)!)
  const newer = JSON.stringify({ ...handoff, quoteId: '999', result: { ...handoff.result, id: '999' } })
  const newerKey = `vietgo:booking-handoff:${scope}:quote:999`
  sessionStorage.setItem(newerKey, newer)
  sessionStorage.setItem(occurrenceLinkKey, '999')

  control.status = 'SUCCESS'
  await user.click(screen.getByRole('button', { name: 'Tải lại trạng thái' }))
  expect(await screen.findByText('GHN-MH-901')).toBeInTheDocument()
  expect(sessionStorage.getItem(newerKey)).toBe(newer)
  expect(sessionStorage.getItem(occurrenceLinkKey)).toBe('999')
  await user.click(screen.getByRole('button', { name: 'Tạo đơn mới' }))
  expect(sessionStorage.getItem(newerKey)).toBe(newer)
  expect(requests.bookings).toHaveLength(1)
})

it('preserves a replacement booking key when a delayed response for the same quote succeeds', async () => {
  const { quote, control, requests } = apiDouble()
  let finishBooking!: () => void
  control.waitForBookingResponse = new Promise<void>(resolve => { finishBooking = resolve })
  mount(`${path}?occurrenceId=42`)
  await waitFor(() => expect(screen.getByRole('button', { name: 'Lấy báo giá mới' })).toBeEnabled())
  const user = await selectQuote()
  await user.click(screen.getByRole('button', { name: 'Xác nhận tạo vận đơn' }))
  await waitFor(() => expect(requests.bookings).toHaveLength(1))
  const handoff = sessionStorage.getItem(handoffKey)
  expect(handoff).not.toBeNull()
  const replacement = { ...requests.bookings[0]!, bookingKey: crypto.randomUUID() }
  saveConfirmation(scope, quote.result.id, { phase: 'sent', input: replacement })

  finishBooking()
  expect(await screen.findByText('Tạo vận đơn thành công', { selector: 'strong' })).toBeInTheDocument()
  expect(readConfirmation(scope, quote.result.id)?.input).toEqual(replacement)
  expect(sessionStorage.getItem(handoffKey)).toBe(handoff)
})

it('shows a safe rejection reason and returns to the quote with editable inputs', async () => {
  const { quote, requests } = apiDouble('FAILED')
  mount()
  await fillQuote(quote)
  const user = await selectQuote()
  await user.click(screen.getByRole('button', { name: 'Xác nhận tạo vận đơn' }))
  expect(await screen.findByText(/GHN báo số điện thoại/)).toBeInTheDocument()
  expect(screen.getByText('PHONE_INVALID').closest('p')).toHaveTextContent('Nguồn lỗi API GHN · Mã lỗi PHONE_INVALID · HTTP 400')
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
  expect(sessionStorage.getItem(handoffKey)).not.toBeNull()
  expect(requests.bookings).toHaveLength(1)
})

it('uses browser Back and Forward for matching steps and reloads a result with GET only', async () => {
  const { quote, rate, control, requests } = apiDouble()
  rate.etaExpectedAt = '2033-05-05T18:30:00Z'
  control.confirmedEtaExpectedAt = '2033-05-06T18:30:00Z'
  const view = mount()
  await fillQuote(quote)
  const user = await selectQuote()
  expect(currentUrl()).toBe(`${reviewPath}?quoteId=21`)

  await user.click(screen.getByRole('button', { name: 'Back' }))
  expect(currentUrl()).toBe(`${choosePath}?quoteId=21`)
  expectStep('Chọn dịch vụ')
  expect(screen.getByRole('button', { name: 'Chọn GHN Giao hàng tiêu chuẩn' })).toBeEnabled()
  await user.click(screen.getByRole('button', { name: 'Forward' }))
  expect(currentUrl()).toBe(`${reviewPath}?quoteId=21`)
  expectStep('Kiểm tra và xác nhận')
  expect(requests.bookings).toHaveLength(0)

  await user.click(screen.getByRole('button', { name: 'Xác nhận tạo vận đơn' }))
  expect(await screen.findByText('GHN-MH-901')).toBeInTheDocument()
  expect(currentUrl()).toBe(resultPath)
  await user.click(screen.getByRole('button', { name: 'Back' }))
  expect(await screen.findByRole('heading', { name: 'So sánh giá vận chuyển' })).toBeInTheDocument()
  expect(currentUrl()).toBe(choosePath)
  await user.click(screen.getByRole('button', { name: 'Forward' }))
  expect(await screen.findByText('GHN-MH-901')).toBeInTheDocument()
  expect(currentUrl()).toBe(resultPath)
  view.unmount()

  sessionStorage.clear()
  const beforeReload = requests.details.length
  mount(resultPath)
  expect(await screen.findByText('GHN-MH-901')).toBeInTheDocument()
  expect(screen.getByText('Dự kiến giao').nextElementSibling).toHaveTextContent(/^01:30 7\/5\/33$/)
  expect(requests.details.length).toBeGreaterThan(beforeReload)
  expect(requests.bookings).toHaveLength(1)
})

it.each([reviewPath, `${reviewPath}?quoteId=999`])('returns to a new quote when confirmation is missing at %s', async url => {
  const { requests } = apiDouble()
  mount(url)
  expect(await screen.findByRole('heading', { name: 'So sánh giá vận chuyển' })).toBeInTheDocument()
  expect(currentUrl()).toBe(choosePath)
  expect(requests.bookings).toHaveLength(0)
})

it('returns to the quote form when a saved confirmation has expired', async () => {
  const { quote, rate, requests } = apiDouble()
  const view = mount()
  await fillQuote(quote)
  await selectQuote()
  const url = currentUrl()
  view.unmount()
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse(rate.expiresAt!) + 1000)

  mount(url)
  expect(await screen.findByRole('heading', { name: 'So sánh giá vận chuyển' })).toBeInTheDocument()
  expect(currentUrl()).toBe(choosePath)
  expect(requests.bookings).toHaveLength(0)
})

it.each(['UNKNOWN', 'PENDING'] as const)('opens a separate booking while %s keeps its original quote and key', async status => {
  const { quote, requests } = apiDouble(status)
  const view = mount()
  await fillQuote(quote)
  const user = await selectQuote()
  await user.click(screen.getByRole('button', { name: 'Xác nhận tạo vận đơn' }))
  expect(await screen.findByText('VG-MH-901')).toBeInTheDocument()
  const oldHandoff = sessionStorage.getItem(handoffKey)
  const oldConfirmation = readConfirmation(scope, '21')
  expect(oldHandoff).not.toBeNull()

  await user.click(screen.getByRole('button', { name: 'Tạo đơn mới' }))
  expect(document.getElementById('sender.name')).toHaveValue('')
  expect(currentUrl()).toBe(choosePath)
  await fillQuote(quote)
  await selectQuote()
  expect(currentUrl()).toBe(`${reviewPath}?quoteId=22`)
  await user.click(screen.getByRole('button', { name: 'Xác nhận tạo vận đơn' }))
  expect(await screen.findByText('VG-MH-902')).toBeInTheDocument()
  expect(requests.bookings).toHaveLength(2)
  expect(requests.bookings[0]?.bookingKey).not.toBe(requests.bookings[1]?.bookingKey)
  expect(sessionStorage.getItem(handoffKey)).toBe(oldHandoff)
  expect(readConfirmation(scope, '21')).toEqual(oldConfirmation)
  view.unmount()

  mount(resultPath)
  expect(await screen.findByText('VG-MH-901')).toBeInTheDocument()
  expect(requests.bookings).toHaveLength(2)
})

it.each([403, 404])('does not expose a shipment result when its GET returns %s', async status => {
  const { control, requests } = apiDouble()
  control.detailError = status
  mount(resultPath)
  expect(await screen.findByText(status === 403 ? 'Bạn không có quyền truy cập dữ liệu này.' : 'Không tìm thấy dữ liệu được yêu cầu.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Xem chi tiết' })).not.toBeInTheDocument()
  expect(requests.bookings).toHaveLength(0)
})

it('keeps a legacy request without a shipment ID accessible on demand from a fresh form', async () => {
  const { quote, rate, requests } = apiDouble()
  const key = `vietgo:booking-handoff:${scope}`
  const legacy = JSON.stringify({ input: quote.input, result: quote.result, rate, quoteId: quote.result.id, rateId: rate.id, isMock: false })
  const booking = { bookingKey: crypto.randomUUID(), rateId: rate.id }
  sessionStorage.setItem(key, legacy)
  saveConfirmation(scope, quote.result.id, { phase: 'sent', input: booking })
  mount()
  const user = userEvent.setup()
  expect(await screen.findByRole('heading', { name: 'So sánh giá vận chuyển' })).toBeInTheDocument()
  expect(document.getElementById('sender.name')).toHaveValue('')
  await user.click(screen.getByRole('link', { name: 'Mở yêu cầu đã gửi trước đây' }))
  expect(currentUrl()).toBe(`${reviewPath}?quoteId=21`)
  expect(screen.getByRole('button', { name: 'Gửi lại cùng yêu cầu' })).toBeEnabled()
  expect(requests.bookings).toHaveLength(0)
  await user.click(screen.getByRole('button', { name: 'Tạo đơn mới' }))
  expect(currentUrl()).toBe(choosePath)
  expect(sessionStorage.getItem(key)).toBe(legacy)
  expect(readConfirmation(scope, quote.result.id)?.input).toEqual(booking)
})
