import { ApiError } from '@/services/api-client'
import { readConfirmation } from './booking-confirmation'
import type { ShipmentService } from './shipment.service'
import type { BookingInput, BookingQuote, BookingStatus, Rate, ShipmentDetail, ShipmentStatus } from './shipment.types'

export const previewCases = ['success', 'failed', 'pending', 'unknown', 'expired', 'empty', 'loading', 'error'] as const
export type PreviewCase = typeof previewCases[number]
export const bookedDemoId = '901'

export function createPreviewQuote(scenario: PreviewCase, clock: number): BookingQuote {
  const quotedAt = new Date(clock - (scenario === 'expired' ? 16 : 1) * 60_000).toISOString()
  const expiresAt = new Date(Date.parse(quotedAt) + 15 * 60_000).toISOString()
  const firstRate: Rate = {
    id: '31', carrier: 'GHN', serviceCode: 'STANDARD', serviceName: 'Giao hàng tiêu chuẩn',
    shippingFee: '30000', surchargeFee: '5000', serviceFee: '0', totalFee: '35000', feeDataStatus: 'COMPLETE',
    etaMinDays: 2, etaMaxDays: 3, etaExpectedAt: null, isAvailable: true, quotedAt, expiresAt,
  }
  return {
    input: {
      sender: { name: 'Shop Mộc Nhiên', phone: '0900000001', address: '18 Nguyễn Thị Minh Khai, phường Sài Gòn, TP. Hồ Chí Minh', provinceCode: '79', wardCode: '26734' },
      receiver: { name: 'Lê Minh Anh', phone: '0900000002', address: '27 Trần Phú, phường Hải Châu, Đà Nẵng', provinceCode: '48', wardCode: '20194' },
      parcel: { description: 'Hai túi cà phê rang xay 250 g', weightGrams: 650, lengthCm: 24, widthCm: 15, heightCm: 10,
        declaredValue: '280000', items: [{ name: 'Cà phê rang xay 250 g', quantity: 2, price: '140000', code: 'CF-250' }] },
      payer: 'SHOP', codAmount: '280000',
    },
    result: {
      id: '21', createdAt: quotedAt,
      attempts: [
        { carrier: 'GHN', status: 'SUCCESS', errorCode: null, isMock: true },
        { carrier: 'GHTK', status: 'SUCCESS', errorCode: null, isMock: true },
      ],
      rates: [firstRate, {
        ...firstRate, id: '32', carrier: 'GHTK', serviceCode: 'ECONOMY', serviceName: 'Giao hàng tiết kiệm',
        shippingFee: '27000', surchargeFee: null, serviceFee: null, totalFee: '27000', feeDataStatus: 'PARTIAL',
        etaMinDays: null, etaMaxDays: null,
      }, {
        ...firstRate, id: '33', serviceCode: 'EXPRESS', serviceName: 'Giao nhanh',
        shippingFee: null, surchargeFee: null, serviceFee: null, totalFee: null, feeDataStatus: 'UNAVAILABLE',
        etaMinDays: null, etaMaxDays: null, isAvailable: false, expiresAt: null,
      }],
    },
  }
}

const demoStatus: Partial<Record<PreviewCase, BookingStatus>> = { failed: 'FAILED', pending: 'PENDING', unknown: 'UNKNOWN' }

export function makePreviewShipment({ quote, rate, id, status, createdAt, bookingKey, transport, codAmount }: {
  quote: BookingQuote
  rate: Rate
  id: string
  status: BookingStatus
  createdAt: string
  bookingKey: string
  transport?: ShipmentStatus
  codAmount?: string
}): ShipmentDetail {
  const success = status === 'SUCCESS'
  const shipmentStatus = success ? transport ?? 'WAITING_PICKUP' : null
  const carrierTrackingCode = success ? `${rate.carrier}-MH-${id}` : null
  const amount = codAmount ?? quote.input.codAmount
  return {
    id, vietgoTrackingCode: `VG-MH-${id}`, carrierTrackingCode, carrier: rate.carrier,
    rateId: rate.id, bookingKey, bookingStatus: status, shipmentStatus,
    confirmedShippingFee: success ? rate.shippingFee : null, confirmedTotalFee: success ? rate.totalFee : null,
    codAmount: amount, statusUpdatedAt: success ? createdAt : null, createdAt,
    ownerUserId: '11', quoteRequestId: quote.result.id,
    sender: quote.input.sender, receiver: quote.input.receiver, parcel: quote.input.parcel, payer: quote.input.payer, selectedRate: rate,
    cod: { shipmentId: id, amount, dataStatus: amount === '0' ? 'NOT_APPLICABLE' : 'PENDING', status: null, carrierStatus: null, source: null, updatedAt: null },
    tracking: { shipmentId: id, shipmentStatus, statusUpdatedAt: success ? createdAt : null, syncStatus: null, lastCheckedAt: null, lastError: null },
    bookingAttempts: [{ id: String(3_000 + Number(id)), attemptNo: 1, status, carrierReference: carrierTrackingCode,
      errorCode: status === 'FAILED' ? 'CARRIER_ERROR' : status === 'UNKNOWN' ? 'CARRIER_TIMEOUT' : null,
      attemptedAt: createdAt, completedAt: status === 'PENDING' ? null : createdAt }],
    updatedAt: status === 'PENDING' ? null : createdAt,
  }
}

const delay = (milliseconds: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal?.aborted) { reject(signal.reason); return }
  const timer = window.setTimeout(() => {
    signal?.removeEventListener('abort', abort)
    resolve()
  }, milliseconds)
  function abort() {
    window.clearTimeout(timer)
    reject(signal?.reason)
  }
  signal?.addEventListener('abort', abort, { once: true })
})

const mockError = (status: number, code: string) => new ApiError('http', 'Dữ liệu xem trước', status, { error: { code } })

export function createPreviewService(quote: BookingQuote, scenario: PreviewCase, scope: string, clock: number): ShipmentService {
  const transports = ['WAITING_PICKUP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED'] as const
  const exampleStates: BookingStatus[] = ['SUCCESS', 'SUCCESS', 'SUCCESS', 'SUCCESS', 'UNKNOWN', 'PENDING', 'FAILED']
  const examples = Array.from({ length: 28 }, (_, index) => {
    const carrierRate = quote.result.rates[index % 2]!
    const createdAt = new Date(clock - (index + 1) * 86_400_000).toISOString()
    const expiresAt = new Date(Date.parse(createdAt) + 15 * 60_000).toISOString()
    return makePreviewShipment({
      quote: { input: quote.input, result: { ...quote.result, id: String(201 + index), createdAt } },
      rate: { ...carrierRate, id: String(301 + index), quotedAt: createdAt, expiresAt },
      id: String(101 + index), status: exampleStates[index % exampleStates.length]!, transport: transports[index % transports.length],
      createdAt, bookingKey: `00000000-0000-4000-8000-${String(101 + index).padStart(12, '0')}`, codAmount: index % 3 === 0 ? '0' : quote.input.codAmount,
    })
  })

  function buildBooking(input: BookingInput) {
    const rate = quote.result.rates.find((item) => item.id === input.rateId)
    if (!rate) throw mockError(404, 'NOT_FOUND')
    return makePreviewShipment({ quote, rate, id: bookedDemoId, status: demoStatus[scenario] ?? 'SUCCESS', createdAt: new Date(clock).toISOString(), bookingKey: input.bookingKey })
  }

  function priorBooking() {
    try {
      const saved = readConfirmation(scope, quote.result.id)
      return saved?.shipmentId === bookedDemoId ? buildBooking(saved.input) : undefined
    } catch {
      return undefined
    }
  }

  return {
    async list({ page, pageSize, carrier, shipmentStatus }, signal) {
      await delay(scenario === 'loading' ? 3_000 : 100, signal)
      if (scenario === 'error') throw mockError(503, 'CARRIERS_UNAVAILABLE')
      const created = priorBooking()
      const rows = scenario === 'empty' ? [] : created ? [created, ...examples] : examples
      const summary = rows.filter((row) => (!carrier || row.carrier === carrier) && (!shipmentStatus || row.shipmentStatus === shipmentStatus))
      const start = (page - 1) * pageSize
      return { items: summary.slice(start, start + pageSize), page, pageSize, total: summary.length }
    },
    async detail(id, signal) {
      await delay(scenario === 'loading' ? 3_000 : 100, signal)
      if (scenario === 'error') throw mockError(503, 'CARRIERS_UNAVAILABLE')
      const shipment = id === bookedDemoId ? priorBooking() : examples.find((row) => row.id === id)
      if (!shipment) throw mockError(404, 'NOT_FOUND')
      return shipment
    },
    async book(input) {
      await delay(450)
      const existing = priorBooking()
      if (existing?.bookingKey === input.bookingKey) return existing
      if (scenario === 'expired') throw mockError(422, 'QUOTE_EXPIRED')
      return buildBooking(input)
    },
  }
}
