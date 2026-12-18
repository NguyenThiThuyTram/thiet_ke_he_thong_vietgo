import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { QuotesPage } from './QuotesPage'
import { canSelect, formatMoney, quoteInputSchema, type QuoteInput, type QuoteResult } from './schema'
import * as service from './service'
import { carrierStatusLabels, feeStatusLabels, ghnEstimatedChargeableGrams } from './presentation'
import { testCatalog } from './address-catalog.test-data'

const rollout = vi.hoisted(() => ({ enabled: false }))
vi.mock('@/config/env', async importOriginal => {
  const config = await importOriginal<typeof import('@/config/env')>()
  return { ...config, env: { ...config.env, get ghnSandboxBookingEnabled() { return rollout.enabled } } }
})

const input: QuoteInput = { sender: { name: 'Sender', phone: '0900000001', address: 'Test A', provinceCode: '79', wardCode: '26734' },
  receiver: { name: 'Receiver', phone: '0900000002', address: 'Test B', provinceCode: '01', wardCode: '00001' },
  parcel: { description: 'Book', weightGrams: 500, items: [] }, codAmount: '0', payer: 'SHOP' }
function result(): QuoteResult {
  return { id: '21', createdAt: new Date().toISOString(), attempts: [
    { carrier: 'GHN', status: 'SUCCESS', errorCode: null, isMock: true }, { carrier: 'GHTK', status: 'FAILED', errorCode: 'CARRIER_ERROR', isMock: false },
  ], rates: [{ id: '42', carrier: 'GHN', serviceCode: 'TEST', serviceName: 'Test Service', shippingFee: '30000', surchargeFee: null,
    serviceFee: null, totalFee: '30000', feeDataStatus: 'PARTIAL', etaMinDays: null, etaMaxDays: null, etaExpectedAt: null,
    isAvailable: true, quotedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 900000).toISOString() }] }
}
function mount(onSelectRate = vi.fn(), initialInput: QuoteInput = input) {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false }, queries: { retry: false } } })}><QuotesPage catalog={testCatalog} initialInput={initialInput} onSelectRate={onSelectRate} /></QueryClientProvider>)
  return onSelectRate
}
afterEach(() => { rollout.enabled = false; vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllEnvs() })
describe('Quotes', () => {
  it('prevents duplicate submissions while a quote request is in flight and permits a new request afterwards', async () => {
    let release!: (value: QuoteResult) => void
    const create = vi.spyOn(service, 'createQuote').mockImplementationOnce(() => new Promise(resolve => { release = resolve })).mockResolvedValue(result())
    mount(); const button = screen.getByRole('button', { name: 'Lấy báo giá mới' })
    fireEvent.submit(button.closest('form')!); fireEvent.submit(button.closest('form')!)
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1))
    await act(async () => { release(result()) })
    await screen.findByRole('heading', { name: 'GHN · Test Service' })
    fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2))
  })
  it('explains GHN volumetric weight without inventing a fee or using missing dimensions', () => {
    expect(ghnEstimatedChargeableGrams({ weightGrams: 500, lengthCm: 20, widthCm: 50, heightCm: 20 })).toBe(4000)
    expect(ghnEstimatedChargeableGrams({ weightGrams: 500, lengthCm: 20 })).toBeNull()
    expect(ghnEstimatedChargeableGrams({ weightGrams: 500, lengthCm: NaN, widthCm: 50, heightCm: 20 })).toBeNull()
    expect(ghnEstimatedChargeableGrams({ weightGrams: 20000, lengthCm: 20, widthCm: 50, heightCm: 20 })).toBeNull()
  })
  it('always shows both carrier rows and keeps technical diagnostics off the ordinary form', () => {
    mount()
    expect(document.querySelectorAll('tr[data-carrier]')).toHaveLength(2)
    expect(screen.getByRole('heading', { name: 'GHN' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'GHTK' })).toBeInTheDocument()
    expect(screen.queryByText(/Production|Sandbox|mapping|15.301|contract|đã xác minh mã/)).toBeNull()
    expect(screen.queryByRole('button', { name: /Chỉ báo giá|Chờ xác minh/ })).toBeNull()
  })
  it.each([
    ['CARRIER_MAPPING_MISSING', 'Chưa lấy được giá cho địa chỉ này.'],
    ['CARRIER_CONFIG_ERROR', 'Dịch vụ tạm thời chưa khả dụng.'],
    ['CARRIER_TIMEOUT', 'Hãng phản hồi chậm. Vui lòng thử lại.'],
    ['CARRIER_UNSUPPORTED_PARCEL', 'Dịch vụ chưa hỗ trợ kiện hàng này.'],
    ['INVALID_ADDRESS', 'Vui lòng kiểm tra lại địa chỉ.'],
  ])('keeps failed GHTK in the table for %s without inventing rates or exposing codes', async (errorCode, message) => {
    const quote = result(); quote.attempts[1]!.errorCode = errorCode
    vi.spyOn(service, 'createQuote').mockResolvedValue(quote); mount()
    fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
    await screen.findByRole('heading', { name: 'GHN · Test Service' })
    const row = within(document.querySelector('tr[data-carrier="GHTK"]') as HTMLElement)
    expect(row.getByText(message)).toBeInTheDocument()
    expect(row.getAllByText('—')).toHaveLength(1)
    expect(row.queryByText(/Test Service|30.000|CARRIER_/)).toBeNull()
    expect(screen.getAllByText('30.000 đ')).toHaveLength(1)
    expect(screen.getByText('31.000 đ')).toBeInTheDocument()
    expect(quote.rates).toHaveLength(1)
  })
  it('keeps old prices for reference but invalidates them when a newer request fails', async () => {
    const create = vi.spyOn(service, 'createQuote').mockResolvedValueOnce(result()).mockRejectedValueOnce(new Error('network'))
    mount(); fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
    await screen.findByRole('heading', { name: 'GHN · Test Service' })
    fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
    await screen.findByText('Không lấy được báo giá')
    expect(screen.getByText('Kết quả của lần báo giá trước')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Chọn dịch vụ' })).toBeNull()
    expect(create).toHaveBeenCalledTimes(2)
  })
  it('ignores a response when editable shipment data changed during the request', async () => {
    let resolve!: (quote: QuoteResult) => void
    vi.spyOn(service, 'createQuote').mockImplementation(() => new Promise(r => { resolve = r }))
    mount(); fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
    await screen.findByText('Đang lấy báo giá độc lập từ GHN/GHTK')
    fireEvent.change(document.getElementById('sender.address')!, { target: { value: 'Changed while pending' } })
    const stale = result(); stale.rates[0]!.serviceName = 'STALE_RESPONSE_MUST_NOT_RENDER'
    await act(async () => { resolve(stale) })
    expect(screen.queryByText(/STALE_RESPONSE_MUST_NOT_RENDER/)).not.toBeInTheDocument()
    expect(document.getElementById('sender.address')).toHaveValue('Changed while pending')
  })
  it.each(['0000000001', '02412345678', '090 000 0001', 'NaN', '+840900000001'])('rejects unsupported phone %s without carrier request', async phone => {
    const create = vi.spyOn(service, 'createQuote'); mount(vi.fn(), { ...input, sender: { ...input.sender, phone } })
    fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
    await screen.findByText(/Nhập số di động Việt Nam/); expect(create).not.toHaveBeenCalled()
  })
  it('acceptance keeps both production prices but blocks GHTK and unverified GHN Sandbox handoff', async () => {
    const quote = result()
    quote.attempts = [{ carrier: 'GHN', status: 'SUCCESS', errorCode: null, isMock: false }, { carrier: 'GHTK', status: 'SUCCESS', errorCode: null, isMock: false }]
    quote.rates[0]!.totalFee = '21001'
    quote.rates.push({ ...quote.rates[0]!, id: '43', carrier: 'GHTK', totalFee: '23210' })
    const original = structuredClone(quote)
    vi.spyOn(service, 'createQuote').mockResolvedValue(quote)
    const selected = mount()
    fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
    await screen.findByText('23.210 đ')
    expect(screen.queryByRole('button', { name: 'Chọn dịch vụ' })).toBeNull()
    expect(screen.getByText('Hiện chỉ hỗ trợ so sánh cước.')).toBeInTheDocument()
    expect(screen.getByText('21.001 đ')).toBeInTheDocument(); expect(screen.getByText('23.210 đ')).toBeInTheDocument()
    expect(selected).not.toHaveBeenCalled(); expect(quote).toEqual(original)
  })
  it('compares confirmed quote components including zero and adds VietGo only to the GHN total', async () => {
    const quote = result()
    Object.assign(quote.rates[0]!, { shippingFee: '20900', totalFee: '21900', ghnFeeBreakdown: { insurance: '1000', cod_fee: '0' } })
    vi.spyOn(service, 'createQuote').mockResolvedValue(quote)
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
    await screen.findByText('Phụ phí GHN')
    const row = within(document.querySelector('tr[data-carrier="GHN"]')!)
    expect(row.getByText('Phí thu hộ GHN').nextElementSibling).toHaveTextContent(/^0 đ$/)
    expect(row.queryByText('Phí hoàn hàng')).toBeNull()
    expect(row.getByText('Tổng cước GHN').nextElementSibling).toHaveTextContent(/^21\.900 đ$/)
    expect(row.getByText('Phí dịch vụ VietGo').nextElementSibling).toHaveTextContent(/^1\.000 đ$/)
    expect(row.getByText('Tổng chi phí dự kiến').nextElementSibling).toHaveTextContent(/^22\.900 đ$/)
  })
  it('keeps a zero GHN total and quotes exactly the VietGo fee', async () => {
    const quote = result()
    Object.assign(quote.rates[0]!, { shippingFee: '0', totalFee: '0' })
    vi.spyOn(service, 'createQuote').mockResolvedValue(quote)
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
    expect((await screen.findByText('Tổng cước GHN')).nextElementSibling).toHaveTextContent(/^0 đ$/)
    expect(screen.getByText('Tổng chi phí dự kiến').nextElementSibling).toHaveTextContent(/^1\.000 đ$/)
    expect(screen.queryByText('Phụ phí GHN')).toBeNull()
  })
  it.each(['eligible', 'expired', 'mock', 'unavailable', 'missing total', 'missing dimensions', 'oversized dimensions'])('checks %s GHN booking without changing the quote result', async scenario => {
    rollout.enabled = true
    const quote = result()
    const rate = quote.rates[0]!
    quote.attempts[0]!.isMock = scenario === 'mock'
    quote.attempts[1] = { carrier: 'GHTK', status: 'SUCCESS', errorCode: null, isMock: false }
    quote.rates.push({ ...rate, id: '43', carrier: 'GHTK', totalFee: '23210' })
    const parcel = { ...input.parcel, lengthCm: 20, widthCm: 15, heightCm: 10 as number | null }
    if (scenario === 'expired') rate.expiresAt = new Date(Date.now() - 1_000).toISOString()
    if (scenario === 'unavailable') rate.isAvailable = false
    if (scenario === 'missing total') rate.totalFee = null
    if (scenario === 'missing dimensions') parcel.heightCm = null
    if (scenario === 'oversized dimensions') parcel.heightCm = 200.01
    const before = structuredClone(quote)
    vi.spyOn(service, 'createQuote').mockResolvedValue(quote)
    const selected = mount(vi.fn(), { ...input, parcel })
    fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
    const action = await screen.findByRole('button', { name: 'Chọn dịch vụ' })
    const ghtk = within(screen.getByRole('heading', { name: 'GHTK · Test Service' }).closest('tr')!)
    expect(ghtk.getByText('23.210 đ')).toBeInTheDocument()
    expect(ghtk.queryByRole('button', { name: 'Chọn dịch vụ' })).not.toBeInTheDocument()
    if (scenario === 'eligible') {
      expect(action).toBeEnabled()
      expect(rate.etaExpectedAt).toBeNull()
      fireEvent.click(action)
      expect(selected).toHaveBeenCalledWith(expect.objectContaining({ rateId: rate.id, isMock: false }))
    } else {
      expect(action).toBeDisabled()
      expect(selected).not.toHaveBeenCalled()
    }
    expect(quote).toEqual(before)
  })

  it('requires a fresh quote when an edit is reverted to the original value', async () => {
    rollout.enabled = true
    const first = result()
    first.attempts[0]!.isMock = false
    const second = { ...first, id: '22', rates: [{ ...first.rates[0]!, id: '44' }] }
    const request = vi.spyOn(service, 'createQuote').mockResolvedValueOnce(first).mockResolvedValueOnce(second)
    const selected = mount(vi.fn(), { ...input, parcel: { ...input.parcel, lengthCm: 20, widthCm: 15, heightCm: 10 } })
    fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
    expect(await screen.findByRole('button', { name: 'Chọn dịch vụ' })).toBeEnabled()
    const address = document.getElementById('sender.address')!
    fireEvent.change(address, { target: { value: 'Changed' } })
    fireEvent.change(address, { target: { value: input.sender.address } })
    expect(screen.getByRole('button', { name: 'Chọn dịch vụ' })).toBeDisabled()
    expect(screen.getByText('Hãy lấy báo giá mới.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Chọn dịch vụ' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Chọn dịch vụ' }))
    expect(request).toHaveBeenCalledTimes(2)
    expect(selected).toHaveBeenCalledWith(expect.objectContaining({ quoteId: '22', rateId: '44' }))
  })
  it('verified address choices update codes without changing the RepeatBox snapshot format or trimming text', async () => {
    const create = vi.spyOn(service, 'createQuote').mockResolvedValue(result())
    const padded = { ...input, sender: { ...input.sender, name: ' Sender ' }, occurrenceId: '88',
      parcel: { ...input.parcel, lengthCm: null, widthCm: null, heightCm: null, declaredValue: null } }
    render(<QueryClientProvider client={new QueryClient()}><QuotesPage initialInput={padded} catalog={testCatalog}/></QueryClientProvider>)
    fireEvent.change(document.getElementById('sender.province')!, { target: { value: '01' } })
    fireEvent.change(document.getElementById('sender.ward')!, { target: { value: '00001' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
    await waitFor(() => expect(create).toHaveBeenCalledOnce())
    expect(create.mock.calls[0]![0]).toEqual({ ...padded, sender: { ...padded.sender, provinceCode: '01', wardCode: '00001' } })
  })
  it('rejects whitespace consistently without rewriting snapshot text', () => {
    for (const side of ['sender', 'receiver'] as const) for (const key of ['name', 'phone', 'address', 'provinceCode', 'wardCode'] as const) {
      expect(quoteInputSchema.safeParse({ ...input, [side]: { ...input[side], [key]: ' \t\n\u00a0' } }).success).toBe(false)
    }
    expect(quoteInputSchema.safeParse({ ...input, parcel: { ...input.parcel, items: [{ name: ' \t', quantity: 1 }] } }).success).toBe(false)
    const padded = { ...input, sender: { ...input.sender, name: ' Sender ' } }
    expect(quoteInputSchema.parse(padded)).toEqual(padded)
  })
  it('localizes every carrier/fee enum without modifying API values', () => {
    expect(Object.keys(carrierStatusLabels)).toEqual(['PENDING', 'SUCCESS', 'NO_SERVICE', 'FAILED', 'TIMEOUT', 'INVALID_RESPONSE'])
    expect(Object.keys(feeStatusLabels)).toEqual(['COMPLETE', 'PARTIAL', 'UNAVAILABLE'])
    expect(carrierStatusLabels.TIMEOUT).toBe('Hãng phản hồi chậm. Vui lòng thử lại.')
  })
  it.each(['success-failed', 'success-no-service', 'failed-no-service', 'unavailable-rates', 'both-no-service'] as const)('renders truthful notices for %s', async scenario => {
    const quote = result()
    if (scenario === 'success-no-service') quote.attempts[1]!.status = 'NO_SERVICE'
    if (scenario === 'failed-no-service') { quote.attempts[0]!.status = 'NO_SERVICE'; quote.rates = [] }
    if (scenario === 'unavailable-rates') quote.rates[0]!.isAvailable = false
    if (scenario === 'both-no-service') { quote.attempts.forEach(a => { a.status = 'NO_SERVICE' }); quote.rates = [] }
    vi.spyOn(service, 'createQuote').mockResolvedValue(quote)
    mount(); fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
    await screen.findByRole('heading', { name: '4. So sánh đơn vị giao hàng' })
    expect(screen.queryByText(/Bạn có thể chọn dịch vụ/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Chọn dịch vụ' })).toBeNull()
    expect(document.querySelectorAll('tr[data-carrier]')).toHaveLength(2)
    if (scenario === 'failed-no-service') { expect(screen.getByText('Chưa lấy được giá. Vui lòng thử lại.')).toBeInTheDocument(); expect(screen.getByText('Hãng chưa phục vụ tuyến này.')).toBeInTheDocument() }
    if (scenario === 'both-no-service') expect(screen.getAllByText('Hãng chưa phục vụ tuyến này.')).toHaveLength(2)
    if (scenario === 'unavailable-rates') expect(screen.getByText('Báo giá chưa khả dụng')).toBeInTheDocument()
    if (scenario === 'success-no-service') expect(screen.getByText('Hãng chưa phục vụ tuyến này.')).toBeInTheDocument()
    expect(screen.queryByText(/GHN: SUCCESS|GHTK: FAILED|PARTIAL/)).toBeNull()
  })
  it('validates nested data and exact bigint VND', () => {
    expect(quoteInputSchema.safeParse(input).success).toBe(true)
    expect(quoteInputSchema.safeParse({ ...input, sender: { ...input.sender, name: '' } }).success).toBe(false)
    expect(quoteInputSchema.safeParse({ ...input, codAmount: '9223372036854775808' }).success).toBe(false)
    expect(quoteInputSchema.safeParse({ ...input, codAmount: 'abc' }).success).toBe(false)
    expect(quoteInputSchema.safeParse({ ...input, occurrenceId: 'abc' }).success).toBe(false)
    expect(formatMoney(null)).toBe('Chưa có dữ liệu')
    expect(formatMoney('9007199254740993').replace(/\D/g, '')).toBe('9007199254740993')
  })
  it('blocks unavailable, expired and missing-total rates but allows missing ETA', () => {
    const rate = result().rates[0]!
    expect(canSelect(rate)).toBe(true)
    expect(canSelect({ ...rate, isAvailable: false })).toBe(false)
    expect(canSelect({ ...rate, totalFee: null })).toBe(false)
    expect(canSelect({ ...rate, quotedAt: new Date(Date.now() - 901000).toISOString(), expiresAt: null })).toBe(false)
  })
  it('shows field validation without requesting a quote', async () => {
    const create = vi.spyOn(service, 'createQuote')
    mount(vi.fn(), { ...input, sender: { ...input.sender, name: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
    expect(await screen.findByText('Vui lòng nhập thông tin')).toBeInTheDocument()
    expect(create).not.toHaveBeenCalled()
  })
  it('renders partial success and keeps Booking unavailable', async () => {
    const quote = result(); const create = vi.spyOn(service, 'createQuote').mockResolvedValue(quote)
    const selected = mount()
    fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
    await screen.findByRole('heading', { name: 'GHN · Test Service' })
    expect(create.mock.calls[0]![0]).toMatchObject(input)
    expect(screen.getByText('Chưa lấy được giá. Vui lòng thử lại.')).toBeInTheDocument()
    expect(screen.getAllByText('—').length).toBeGreaterThan(1)
    expect(screen.queryByText('Chưa có dữ liệu ETA')).toBeNull()
    expect(screen.getAllByText(/Mock \/ Demo/).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Chọn dịch vụ' })).toBeNull()
    expect(selected).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('COD (VND) *'), { target: { value: '1' } })
    expect(screen.getByText('Thông tin gửi hàng đã thay đổi')).toBeInTheDocument()
    expect(screen.queryByText(/Bạn có thể chọn dịch vụ/)).toBeNull()
  })
  it('shows pending and errors without stale selectable quotes', async () => {
    let reject!: (reason: Error) => void
    vi.spyOn(service, 'createQuote').mockImplementation(() => new Promise((_resolve, fail) => { reject = fail }))
    mount(); fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
    expect(await screen.findByText('Đang lấy báo giá độc lập từ GHN/GHTK')).toBeInTheDocument()
    await act(async () => reject(new Error('offline')))
    expect(await screen.findByText('Không lấy được báo giá')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Chọn dịch vụ' })).not.toBeInTheDocument()
  })
  it('renders no-service result', async () => {
    vi.spyOn(service, 'createQuote').mockResolvedValue({ ...result(), rates: [], attempts: result().attempts.map(a => ({ ...a, status: 'NO_SERVICE', errorCode: null })) })
    mount(); fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
    expect(await screen.findAllByText('Hãng chưa phục vụ tuyến này.')).toHaveLength(2)
  })
})
