import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/services/api-client'
import { BookingFlow } from './BookingFlow'
import { readConfirmation } from './booking-confirmation'
import { ShipmentDetailPage } from './ShipmentDetailPage'
import { ShipmentsPage } from './ShipmentsPage'
import { formatEta, formatMoney } from './shipment-display'
import { createPreviewQuote, makePreviewShipment } from './shipment.fixtures'
import { shipmentApiService, type ShipmentService } from './shipment.service'
import type { BookingInput, BookingStatus, ShipmentFilters } from './shipment.types'

vi.mock('@/config/env', async importOriginal => {
  const config = await importOriginal<typeof import('@/config/env')>()
  return { ...config, env: { ...config.env, ghnSandboxBookingEnabled: true } }
})

const scope = 'mock:shop-session:11'
const labels = {
  SUCCESS: 'Tạo vận đơn thành công', FAILED: 'Tạo vận đơn thất bại',
  PENDING: 'Đang xử lý yêu cầu', UNKNOWN: 'Đang xác minh kết quả tạo vận đơn',
} as const

function setup(status: BookingStatus = 'SUCCESS', scenario: 'success' | 'expired' = 'success') {
  const clock = Date.now()
  const quote = createPreviewQuote(scenario, clock)
  quote.result.attempts[0]!.isMock = false
  quote.input.occurrenceId = '42'
  const shipment = makePreviewShipment({ quote, rate: quote.result.rates[0]!, id: '901', status,
    createdAt: new Date(clock).toISOString(), bookingKey: crypto.randomUUID() })
  const service = {
    book: vi.fn(async (input: BookingInput) => ({ ...shipment, bookingKey: input.bookingKey })),
    detail: vi.fn(async () => shipment),
    list: vi.fn(async ({ page, pageSize }: ShipmentFilters) => ({ page, pageSize, items: [shipment], total: 28 })),
  } satisfies ShipmentService
  return { quote, service, shipment }
}

function inPortal(view: ReactNode, entry = '/app/van-don') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false, gcTime: 0 } } })
  return { ...render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[entry]}>{view}</MemoryRouter></QueryClientProvider>), client }
}

function bookingView(quote: ReturnType<typeof setup>['quote'], service: ShipmentService, initialRateId?: string) {
  return <BookingFlow quote={quote} service={service} scope={scope} initialRateId={initialRateId}
    onEditQuote={vi.fn()} onOpenShipments={vi.fn()} onOpenShipment={vi.fn()} onStartNew={vi.fn()} />
}

beforeEach(() => sessionStorage.clear())

describe('Booking flow', () => {
  it.each([null, '', '0', '2033-02-30T00:00:00Z', '2033-05-06T18:30:00'])('dùng ETA báo giá khi ETA xác nhận không hợp lệ (%j)', confirmed => {
    const { quote } = setup()
    const rate = quote.result.rates[0]!
    rate.etaExpectedAt = '2033-05-06T18:30:00Z'
    expect(formatEta(rate, confirmed)).toBe('01:30 7/5/33')
    rate.etaExpectedAt = '0'
    expect(formatEta(rate, confirmed)).toBe('GHN chưa cung cấp thời gian giao dự kiến')
  })

  it('hiển thị thông báo của GHN khi báo giá và vận đơn đều thiếu ETA', async () => {
    const { quote, service } = setup()
    const rate = quote.result.rates[0]!
    rate.etaMinDays = null
    rate.etaMaxDays = null
    inPortal(bookingView(quote, service, rate.id))

    const unavailable = 'GHN chưa cung cấp thời gian giao dự kiến'
    expect(screen.getByText('Dự kiến giao').nextElementSibling).toHaveTextContent(unavailable)
    await userEvent.click(screen.getByRole('button', { name: 'Xác nhận tạo vận đơn' }))
    expect(await screen.findByText(labels.SUCCESS, { selector: 'strong' })).toBeVisible()
    expect(screen.getByText('Dự kiến giao').nextElementSibling).toHaveTextContent(unavailable)
  })

  it('hiển thị hàng hóa nhập thật và cộng phí VietGo một lần trên báo giá đã chọn', () => {
    const { quote, service } = setup()
    const rate = quote.result.rates[0]!
    Object.assign(rate, { shippingFee: '20900', totalFee: '21900', ghnFeeBreakdown: { insurance: '1000', cod_fee: '0' } })
    quote.input.parcel.items = [{ name: 'Giày thể thao', quantity: 2, code: 'GD-01', price: '0' }, { name: 'Dép', quantity: 1 }]
    inPortal(bookingView(quote, service, rate.id))

    expect(screen.getByText('Giày thể thao × 2')).toBeVisible()
    expect(screen.getByText('Dép × 1')).toBeVisible()
    expect(screen.getByText('Mã hàng GD-01')).toBeVisible()
    expect(screen.getByText('Đơn giá 0 ₫')).toBeVisible()
    expect(screen.getAllByText(/Đơn giá/)).toHaveLength(1)
    expect(screen.getByText('Phí thu hộ GHN').nextElementSibling).toHaveTextContent(/^0 đ$/)
    expect(screen.queryByText('Phí hoàn hàng')).toBeNull()
    expect(screen.getByText('Bên trả phí').nextElementSibling).toHaveTextContent(/^Người gửi$/)
    expect(screen.getByText('Tổng chi phí dự kiến').nextElementSibling).toHaveTextContent(/^22\.900 đ$/)
  })

  it('hiện kết quả SUCCESS dù truy vấn phụ phí thất bại và giữ tổng cước đã xác nhận', async () => {
    const { quote, service, shipment } = setup()
    shipment.confirmedShippingFee = '20900'
    shipment.confirmedTotalFee = '20900'
    shipment.payer = 'RECEIVER'
    shipment.selectedRate.etaExpectedAt = '2033-05-06T18:30:00Z'
    const ghnFees = vi.fn().mockRejectedValue(new ApiError('network', 'unavailable'))
    const user = userEvent.setup()
    inPortal(bookingView(quote, { ...service, ghnFees }, quote.result.rates[0]!.id))
    expect(ghnFees).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Xác nhận tạo vận đơn' }))
    expect(await screen.findByText(labels.SUCCESS, { selector: 'strong' })).toBeVisible()
    await waitFor(() => expect(ghnFees).toHaveBeenCalledTimes(1))
    expect(screen.getByText('Tổng cước GHN đã xác nhận').nextElementSibling).toHaveTextContent(/^20\.900 đ$/)
    expect(screen.getByText('Tổng chi phí sau tạo đơn').nextElementSibling).toHaveTextContent(/^21\.900 đ$/)
    expect(screen.getByText('Bên trả phí').nextElementSibling).toHaveTextContent(/^Người nhận$/)
    expect(screen.getByText('Dự kiến giao').nextElementSibling).toHaveTextContent(/^01:30 7\/5\/33$/)
    expect(screen.queryByText('Phụ phí GHN tra cứu')).toBeNull()
    expect(service.book).toHaveBeenCalledTimes(1)
  })

  it('chặn Rate không khả dụng và Rate hết hạn, kể cả khi mở thẳng bước xác nhận', async () => {
    const { quote, service } = setup('SUCCESS', 'expired')
    const user = userEvent.setup()
    const view = inPortal(bookingView(quote, service))
    expect(screen.getByRole('button', { name: 'Chọn GHN Giao hàng tiêu chuẩn' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Chọn GHN Giao nhanh' })).toBeDisabled()
    expect(screen.getAllByText('Hết hạn')).toHaveLength(2)
    view.unmount()
    inPortal(bookingView(quote, service, '31'))
    const confirm = screen.getByRole('button', { name: 'Xác nhận tạo vận đơn' })
    expect(confirm).toBeDisabled()
    await user.click(confirm)
    expect(service.book).not.toHaveBeenCalled()
  })

  it.each(Object.entries(labels))('hiển thị kết quả %s và chỉ gửi một lần', async (state, label) => {
    const { quote, service } = setup(state as BookingStatus)
    const user = userEvent.setup()
    inPortal(bookingView(quote, service))
    await user.click(screen.getByRole('button', { name: 'Chọn GHN Giao hàng tiêu chuẩn' }))
    expect(screen.getByRole('heading', { name: 'Kiểm tra và xác nhận' })).toHaveFocus()
    expect(screen.getByText('Shop Mộc Nhiên · 0900000001')).toBeInTheDocument()
    expect(screen.getByText('Tiền thu hộ (COD)')).toBeInTheDocument()
    await user.dblClick(screen.getByRole('button', { name: 'Xác nhận tạo vận đơn' }))
    expect(await screen.findByText(label, { selector: 'strong' })).toBeInTheDocument()
    expect(screen.getByText('Trạng thái tạo đơn')).toBeInTheDocument()
    expect(screen.getByText('Mã vận đơn hãng')).toBeInTheDocument()
    if (state === 'UNKNOWN') {
      expect(screen.getByText('VietGo chưa xác định được kết quả tạo vận đơn từ hãng vận chuyển. Vui lòng kiểm tra lại trạng thái yêu cầu và không tạo lại đơn để tránh phát sinh vận đơn trùng.')).toBeInTheDocument()
    }
    expect(service.book).toHaveBeenCalledTimes(1)
    expect(service.book.mock.calls[0]?.[0]).toMatchObject({ rateId: '31', occurrenceId: '42', bookingKey: expect.stringMatching(/^[\da-f-]{36}$/) })
    if (state === 'PENDING' || state === 'UNKNOWN') {
      await user.click(screen.getByRole('button', { name: 'Tải lại trạng thái' }))
      expect(service.detail).toHaveBeenCalled()
      expect(screen.queryByRole('button', { name: 'Gửi lại cùng yêu cầu' })).not.toBeInTheDocument()
      expect(service.book).toHaveBeenCalledTimes(1)
    }
    if (state !== 'SUCCESS') expect(screen.queryByText('Tạo vận đơn thành công')).not.toBeInTheDocument()
  })

  it.each([
    { errorCode: 'RECEIVER_WARD_BLOCKED', apiDiagnostic: { httpStatus: 400, responseCode: 400 }, source: 'API GHN' },
    { errorCode: 'BOOKING_PERSISTENCE_UNCERTAIN', apiDiagnostic: undefined, source: 'VietGo' },
  ])('giữ UNKNOWN và phân biệt nguồn lỗi $source', async ({ errorCode, apiDiagnostic, source }) => {
    const { quote, shipment, service } = setup('UNKNOWN')
    Object.assign(shipment.bookingAttempts[0]!, { errorCode, apiDiagnostic, errorMessage: 'private message and password' })
    const user = userEvent.setup()
    inPortal(bookingView(quote, service, '31'))
    await user.click(screen.getByRole('button', { name: 'Xác nhận tạo vận đơn' }))

    const diagnostic = (await screen.findByText(errorCode)).closest('p')
    expect(diagnostic).toHaveTextContent(`Nguồn lỗi ${source} · Mã lỗi ${errorCode}`)
    if (apiDiagnostic) expect(diagnostic).toHaveTextContent('HTTP 400')
    expect(screen.getByText(labels.UNKNOWN, { selector: 'strong' })).toBeInTheDocument()
    expect(screen.queryByText('private message and password')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Tạo đơn mới' })).not.toBeInTheDocument()
    expect(service.book).toHaveBeenCalledTimes(1)
  })

  it('shows safe diagnostics for each attempt in shipment detail and filters unrecognized values', async () => {
    const { shipment, service } = setup('UNKNOWN')
    const latest = shipment.bookingAttempts[0]!
    shipment.bookingAttempts = [
      { ...latest, errorCode: 'synthetic-token-do-not-render' },
      { ...latest, id: '902', attemptNo: 2, errorCode: 'SERVER_ERROR_COMMON', apiDiagnostic: { httpStatus: 502, responseCode: 500 } },
    ]
    const user = userEvent.setup()
    inPortal(<ShipmentDetailPage id={shipment.id} service={service} scope={scope} onBack={vi.fn()} />)
    expect((await screen.findByText('SERVER_ERROR_COMMON')).closest('p')).toHaveTextContent('HTTP 502 · Mã phản hồi 500')
    const dialog = screen.getByRole('dialog', { hidden: true })
    Object.assign(dialog, {
      showModal: () => dialog.setAttribute('open', ''),
      close: () => dialog.removeAttribute('open'),
    })
    await user.click(screen.getByRole('button', { name: 'Xem lần gửi 1' }))
    expect(screen.getByRole('dialog')).not.toHaveTextContent('synthetic-token-do-not-render')
    await user.click(screen.getByRole('button', { name: 'Đóng' }))
    await user.click(screen.getByRole('button', { name: 'Xem lần gửi 2' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Nguồn lỗi API GHN · Mã lỗi SERVER_ERROR_COMMON · HTTP 502 · Mã phản hồi 500')
  })

  it('giữ UUID và payload qua reload trước khi gửi và sau khi mất phản hồi', async () => {
    const { quote, service } = setup('UNKNOWN')
    const user = userEvent.setup()
    service.book.mockRejectedValueOnce(new ApiError('network', 'offline'))
    let view = inPortal(bookingView(quote, service))
    await user.click(screen.getByRole('button', { name: 'Chọn GHN Giao hàng tiêu chuẩn' }))
    const input = readConfirmation(scope, quote.result.id)?.input
    expect(input).toBeDefined()
    view.unmount()
    view = inPortal(bookingView(quote, service))
    await user.click(screen.getByRole('button', { name: 'Xác nhận tạo vận đơn' }))
    expect(await screen.findByRole('button', { name: 'Gửi lại cùng yêu cầu' })).toBeEnabled()
    view.unmount()
    inPortal(bookingView(quote, service))
    expect(service.book).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Gửi lại cùng yêu cầu' }))
    expect(await screen.findByText(labels.UNKNOWN, { selector: 'strong' })).toBeInTheDocument()
    expect(service.book.mock.calls).toEqual([[input], [input]])
  })

  it('invalidate danh sách khi tạo booking và khi GET nhận kết luận xác minh mới', async () => {
    const { quote, service, shipment } = setup('UNKNOWN')
    const user = userEvent.setup()
    const { client } = inPortal(bookingView(quote, service, '31'))
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    await user.click(screen.getByRole('button', { name: 'Xác nhận tạo vận đơn' }))
    expect(await screen.findByText(labels.UNKNOWN, { selector: 'strong' })).toBeInTheDocument()
    const listQuery = { queryKey: ['shop-shipments', scope, 'list'] }
    expect(invalidate).toHaveBeenCalledWith(listQuery)
    invalidate.mockClear()
    const { bookingKey } = service.book.mock.calls[0]![0]
    service.detail.mockResolvedValue({ ...shipment, bookingKey, bookingStatus: 'SUCCESS', carrierTrackingCode: 'GHN-VERIFIED' })
    await user.click(screen.getByRole('button', { name: 'Tải lại trạng thái' }))
    expect(await screen.findByText('GHN-VERIFIED')).toBeInTheDocument()
    expect(invalidate).toHaveBeenCalledWith(listQuery)
    expect(service.book).toHaveBeenCalledTimes(1)
    invalidate.mockRestore()
  })

  it.each([
    ['QUOTE_EXPIRED', 'Báo giá đã hết hạn. Vui lòng lấy báo giá mới.'],
    ['RATE_NOT_BOOKABLE', 'Dịch vụ này không thể dùng để tạo vận đơn. Vui lòng chọn lại dịch vụ hoặc lấy báo giá mới.'],
    ['BOOKING_UNAVAILABLE', 'Tạo vận đơn đang tạm thời chưa khả dụng. Bạn có thể quay lại báo giá.'],
    ['BOOKING_KEY_CONFLICT', 'Lần xác nhận này không khớp với yêu cầu đã lưu.'],
    ['FORBIDDEN', 'Bạn không có quyền truy cập dữ liệu này.'],
  ])('giữ lỗi %s qua reload và hướng về báo giá', async (code, message) => {
    const { quote, service } = setup()
    const user = userEvent.setup()
    service.book.mockRejectedValueOnce(new ApiError('http', 'Request failed', 422, { error: { code } }))
    const view = inPortal(bookingView(quote, service, '31'))
    await user.click(screen.getByRole('button', { name: 'Xác nhận tạo vận đơn' }))
    expect(await screen.findByText(message)).toBeInTheDocument()
    const sent = readConfirmation(scope, quote.result.id)?.input
    view.unmount()
    inPortal(bookingView(quote, service, '31'))
    expect(screen.getByText(message)).toBeInTheDocument()
    if (code === 'FORBIDDEN') {
      expect(screen.queryByRole('button', { name: 'Về báo giá' })).not.toBeInTheDocument()
    } else {
      expect(screen.getByRole('button', { name: 'Về báo giá' })).toBeEnabled()
    }
    expect(screen.queryByRole('button', { name: 'Gửi lại cùng yêu cầu' })).not.toBeInTheDocument()
    expect(readConfirmation(scope, quote.result.id)?.input).toEqual(sent)
    expect(service.book).toHaveBeenCalledTimes(1)
  })
})

describe('Danh sách và chi tiết', () => {
  it('lọc ngày tạo và đổi số đơn mỗi trang', async () => {
    const { service } = setup()
    inPortal(<ShipmentsPage service={service} scope={scope} onCreate={vi.fn()} onOpenShipment={vi.fn()} />, '/app/van-don?page=2')
    await screen.findByText('Danh sách vận đơn')
    fireEvent.change(screen.getByLabelText('Ngày tạo từ'), { target: { value: '2026-12-01' } })
    await waitFor(() => expect(service.list.mock.calls.at(-1)?.[0]).toMatchObject({ page: 1, createdFrom: '2026-12-01' }))
    fireEvent.change(screen.getByLabelText('Ngày tạo đến'), { target: { value: '2026-12-19' } })
    await waitFor(() => expect(service.list.mock.calls.at(-1)?.[0]).toMatchObject({ createdTo: '2026-12-19' }))
    await userEvent.selectOptions(screen.getByLabelText('Mỗi trang'), '50')
    await waitFor(() => expect(service.list.mock.calls.at(-1)?.[0]).toMatchObject({ page: 1, pageSize: 50, createdFrom: '2026-12-01' }))
  })

  it('giữ mô tả khi thiếu mặt hàng và hiển thị phí 0 từ truy vấn đọc riêng', async () => {
    const { service, shipment } = setup()
    shipment.parcel = { weightGrams: 500, description: 'Giày dép', items: [] }
    shipment.confirmedShippingFee = '20900'
    shipment.confirmedTotalFee = '20900'
    const ghnFees = vi.fn().mockResolvedValue({ shippingFee: '20900', totalFee: '30000', breakdown: { insurance: '0' } })
    shipment.confirmedEtaExpectedAt = '2033-05-06T18:30:00Z'
    inPortal(<ShipmentDetailPage id={shipment.id} service={{ ...service, ghnFees }} scope={scope} onBack={vi.fn()} />)
    expect(await screen.findByText('01:30 7/5/33')).toBeVisible()

    expect(await screen.findByText('Giày dép')).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Hàng hóa' })).toBeNull()
    expect(screen.queryByText('Giá trị khai báo')).toBeNull()
    await userEvent.click(await screen.findByText('Phụ phí GHN tra cứu'))
    expect(screen.getByText('Phí khai giá GHN').nextElementSibling).toHaveTextContent(/^0 đ$/)
    expect(screen.queryByText('Phí thu hộ GHN')).toBeNull()
    expect(screen.getByText('Tổng cước GHN đã xác nhận').nextElementSibling).toHaveTextContent(/^20\.900 đ$/)
    expect(screen.getByText('Tổng chi phí sau tạo đơn').nextElementSibling).toHaveTextContent(/^21\.900 đ$/)
  })

  it('đổi trang, lọc đúng trường trong contract, tải rỗng và báo lỗi', async () => {
    const { service } = setup()
    const user = userEvent.setup()
    service.list.mockResolvedValueOnce({ page: 1, pageSize: 10, items: [], total: 28 })
    inPortal(<ShipmentsPage service={service} scope={scope} onCreate={vi.fn()} onOpenShipment={vi.fn()} />)
    await user.click(await screen.findByRole('button', { name: 'Sau' }))
    await waitFor(() => expect(service.list.mock.calls.at(-1)?.[0]).toEqual({ page: 2, pageSize: 10, carrier: undefined, createdFrom: undefined, createdTo: undefined }))
    expect(await screen.findByRole('columnheader', { name: 'Vận đơn' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Ngày tạo' })).toBeInTheDocument()
    service.list.mockResolvedValueOnce({ page: 1, pageSize: 10, items: [], total: 0 })
    await user.selectOptions(screen.getByLabelText('Hãng vận chuyển'), 'GHTK')
    expect(await screen.findByText('Không tìm thấy vận đơn phù hợp')).toBeInTheDocument()
    service.list.mockRejectedValueOnce(new ApiError('network', 'offline'))
    fireEvent.change(screen.getByLabelText('Ngày tạo từ'), { target: { value: '2026-12-01' } })
    expect(await screen.findByRole('alert')).toHaveTextContent('Không thể tải danh sách vận đơn')
    expect(service.list.mock.calls.at(-1)?.[0]).toEqual({ page: 1, pageSize: 10, carrier: 'GHTK', createdFrom: '2026-12-01', createdTo: undefined })
  })

  it('hiển thị dữ liệu thiếu, mở điểm nối Tracking chủ động và chuyển ID sang Khiếu nại', async () => {
    const { service, shipment } = setup('UNKNOWN')
    const renderTrackingHistory = vi.fn(() => <p>Timeline minh họa</p>)
    const user = userEvent.setup()
    inPortal(<ShipmentDetailPage id={shipment.id} service={service} scope={scope} onBack={vi.fn()} renderTrackingHistory={renderTrackingHistory} />)
    expect(await screen.findByRole('heading', { name: 'Theo dõi vận chuyển' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Lịch sử đặt vận đơn' })).not.toBeInTheDocument()
    expect(screen.getByText('Cập nhật trạng thái vận chuyển')).toBeInTheDocument()
    expect(screen.getByText('Cập nhật lần cuối')).toBeInTheDocument()
    expect(screen.getAllByText('Chưa có dữ liệu').length).toBeGreaterThan(3)
    expect(screen.getByRole('link', { name: 'Tạo khiếu nại' })).toHaveAttribute('href', '/app/khieu-nai?shipmentId=901')
    expect(renderTrackingHistory).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Xem lịch sử vận chuyển' }))
    expect(screen.getByText('Timeline minh họa')).toBeInTheDocument()
    expect(within(screen.getByRole('complementary')).getByRole('heading', { name: 'Thông tin COD' })).toBeInTheDocument()
    expect(formatMoney(null)).toBe('Chưa có dữ liệu')
    expect(formatMoney('0')).toBe('0 ₫')
    expect(formatMoney('9007199254740993').replace(/\D/g, '')).toBe('9007199254740993')
  })
})

it('chuyển request đúng OpenAPI và giữ nguyên lỗi ở chế độ API', async () => {
  const transport = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('{}', { status: 200 }))
    .mockResolvedValueOnce(new Response('{}', { status: 200 }))
    .mockResolvedValueOnce(new Response('{"error":{"code":"QUOTE_EXPIRED"}}', { status: 422 }))
  try {
    await shipmentApiService.list({ page: 2, pageSize: 20, shipmentStatus: 'DELIVERED', carrier: 'GHN' })
    await shipmentApiService.detail('-11')
    const input = { rateId: '31', occurrenceId: '42', bookingKey: crypto.randomUUID() }
    await expect(shipmentApiService.book(input)).rejects.toMatchObject({ status: 422 })
    const [listUrl, detailUrl, bookingUrl] = transport.mock.calls.map(([url]) => new URL(String(url)))
    expect(listUrl!.pathname).toMatch(/\/shipments$/)
    expect(Object.fromEntries(listUrl!.searchParams)).toEqual({ page: '2', pageSize: '20', carrier: 'GHN', shipmentStatus: 'DELIVERED' })
    expect(detailUrl!.pathname).toMatch(/\/shipments\/-11$/)
    expect(bookingUrl!.pathname).toMatch(/\/shipments\/bookings$/)
    expect(transport.mock.calls[2]?.[1]).toMatchObject({ method: 'POST', body: JSON.stringify(input) })
    expect(transport).toHaveBeenCalledTimes(3)
  } finally {
    transport.mockRestore()
  }
})
