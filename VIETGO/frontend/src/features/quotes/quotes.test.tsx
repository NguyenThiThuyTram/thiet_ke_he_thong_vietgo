import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { QuotesPage } from './QuotesPage'
import { canSelect, formatMoney, quoteInputSchema, type QuoteInput, type QuoteResult } from './schema'
import * as service from './service'
import { carrierStatusLabels, feeStatusLabels } from './presentation'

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
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false }, queries: { retry: false } } })}><QuotesPage initialInput={initialInput} onSelectRate={onSelectRate} /></QueryClientProvider>)
  return onSelectRate
}
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllEnvs() })
describe('Quotes', () => {
  it('acceptance keeps both production prices but blocks GHTK and unverified GHN Sandbox handoff', async () => {
    vi.stubEnv('VITE_QUOTES_ACCEPTANCE_MODE', '1')
    const quote = result()
    quote.attempts = [{ carrier: 'GHN', status: 'SUCCESS', errorCode: null, isMock: false }, { carrier: 'GHTK', status: 'SUCCESS', errorCode: null, isMock: false }]
    quote.rates[0]!.totalFee = '21001'
    quote.rates.push({ ...quote.rates[0]!, id: '43', carrier: 'GHTK', totalFee: '23210' })
    const original = structuredClone(quote)
    vi.spyOn(service, 'createQuote').mockResolvedValue(quote)
    const selected = mount()
    fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
    const ghtk = await screen.findByRole('button', { name: 'Chỉ báo giá' })
    const ghn = screen.getByRole('button', { name: 'Chờ xác minh Sandbox' })
    expect(ghtk).toBeDisabled(); expect(ghn).toBeDisabled()
    expect(screen.getByText('Hiện chỉ hỗ trợ báo giá và so sánh cước')).toBeInTheDocument()
    expect(screen.getByText('21.001 đ')).toBeInTheDocument(); expect(screen.getByText('23.210 đ')).toBeInTheDocument()
    fireEvent.click(ghtk); fireEvent.click(ghn)
    expect(selected).not.toHaveBeenCalled(); expect(quote).toEqual(original)
  })
  it('verified address choices update codes without changing the RepeatBox snapshot format or trimming text', async () => {
    const create = vi.spyOn(service, 'createQuote').mockResolvedValue(result())
    const padded = { ...input, sender: { ...input.sender, name: ' Sender ' }, occurrenceId: '88',
      parcel: { ...input.parcel, lengthCm: null, widthCm: null, heightCm: null, declaredValue: null } }
    const addresses = [
      { provinceCode: '79', wardCode: '26734', provinceName: 'Synthetic A', wardName: 'Synthetic Ward A' },
      { provinceCode: '01', wardCode: '00001', provinceName: 'Synthetic B', wardName: 'Synthetic Ward B' },
    ]
    render(<QueryClientProvider client={new QueryClient()}><QuotesPage initialInput={padded} addresses={addresses}/></QueryClientProvider>)
    const areas = screen.getAllByLabelText('Tỉnh/thành · Phường/xã *')
    fireEvent.change(areas[0]!, { target: { value: JSON.stringify(['01', '00001']) } })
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
    expect(carrierStatusLabels.TIMEOUT).toBe('Hết thời gian chờ')
  })
  it.each(['success-failed', 'success-no-service', 'failed-no-service', 'unavailable-rates', 'both-no-service'] as const)('renders truthful notices for %s', async scenario => {
    const quote = result()
    if (scenario === 'success-no-service') quote.attempts[1]!.status = 'NO_SERVICE'
    if (scenario === 'failed-no-service') { quote.attempts[0]!.status = 'NO_SERVICE'; quote.rates = [] }
    if (scenario === 'unavailable-rates') quote.rates[0]!.isAvailable = false
    if (scenario === 'both-no-service') { quote.attempts.forEach(a => { a.status = 'NO_SERVICE' }); quote.rates = [] }
    vi.spyOn(service, 'createQuote').mockResolvedValue(quote)
    mount(); fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
    await screen.findByRole('heading', { name: 'Kết quả báo giá' })
    const canChoose = ['success-failed', 'success-no-service'].includes(scenario)
    if (canChoose) expect(screen.getByText(/Bạn có thể chọn dịch vụ/)).toBeInTheDocument()
    else expect(screen.queryByText(/Bạn có thể chọn dịch vụ/)).toBeNull()
    if (canChoose) expect(screen.getByRole('button', { name: 'Chọn dịch vụ' })).toBeEnabled()
    else screen.queryAllByRole('button', { name: 'Chọn dịch vụ' }).forEach(button => expect(button).toBeDisabled())
    if (scenario === 'failed-no-service') { expect(screen.getByText('Chưa có báo giá để chọn')).toBeInTheDocument(); expect(screen.queryByText('Không có dịch vụ phù hợp')).toBeNull() }
    if (scenario === 'both-no-service') expect(screen.getByText(/Cả hai hãng không có dịch vụ phù hợp/)).toBeInTheDocument()
    if (scenario === 'unavailable-rates') expect(screen.getByText('Không có báo giá khả dụng')).toBeInTheDocument()
    if (scenario === 'success-no-service') expect(screen.getByText('Chỉ một hãng có dịch vụ')).toBeInTheDocument()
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
  it('renders partial success, missing fees/ETA, mock label and sends Booking handoff', async () => {
    const quote = result(); const create = vi.spyOn(service, 'createQuote').mockResolvedValue(quote)
    const selected = mount()
    fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
    const choose = await screen.findByRole('button', { name: 'Chọn dịch vụ' })
    expect(create.mock.calls[0]![0]).toMatchObject(input)
    expect(screen.getByText('Kết quả chưa đầy đủ')).toBeInTheDocument()
    expect(screen.getAllByText('Chưa có dữ liệu').length).toBe(2)
    expect(screen.getByText('Chưa có dữ liệu ETA')).toBeInTheDocument()
    expect(screen.getAllByText(/Mock \/ Demo/).length).toBeGreaterThan(0)
    expect(choose).toBeEnabled(); fireEvent.click(choose)
    expect(selected).toHaveBeenCalledWith(expect.objectContaining({ quoteId: '21', rateId: '42', isMock: true, input: expect.objectContaining({ codAmount: '0', payer: 'SHOP' }) }))
    fireEvent.change(screen.getByLabelText('COD (VND) *'), { target: { value: '1' } })
    expect(choose).toBeDisabled()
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
  it('disables rate when it expires while page remains open', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const quote = result(); quote.rates[0]!.expiresAt = new Date(Date.now() + 1500).toISOString()
    vi.spyOn(service, 'createQuote').mockResolvedValue(quote)
    mount(); fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
    const choose = await screen.findByRole('button', { name: 'Chọn dịch vụ' })
    expect(choose).toBeEnabled()
    vi.setSystemTime(Date.now() + 2000)
    await waitFor(() => expect(choose).toBeDisabled(), { timeout: 4000 })
    expect(screen.getByText(/Báo giá hết hạn/)).toBeInTheDocument()
  })
  it('renders no-service result', async () => {
    vi.spyOn(service, 'createQuote').mockResolvedValue({ ...result(), rates: [], attempts: result().attempts.map(a => ({ ...a, status: 'NO_SERVICE', errorCode: null })) })
    mount(); fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
    expect(await screen.findByText('Không có dịch vụ phù hợp')).toBeInTheDocument()
  })
})
