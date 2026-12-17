import type { BookingInput } from './shipment.types'

const rejectionCodes = ['BOOKING_UNAVAILABLE', 'QUOTE_EXPIRED', 'RATE_NOT_BOOKABLE', 'BOOKING_KEY_CONFLICT', 'FORBIDDEN', 'CONFLICT'] as const
type BookingRejection = typeof rejectionCodes[number]

export function isBookingRejection(value: unknown): value is BookingRejection {
  return rejectionCodes.some(code => code === value)
}

export interface Confirmation {
  input: BookingInput
  phase: 'draft' | 'sent'
  shipmentId?: string
  rejectionCode?: BookingRejection
}

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const dbIdPattern = /^-?\d+$/
const storageKey = (scope: string, quoteId: string) => `vietgo:shipment-confirmation:${encodeURIComponent(scope)}:${encodeURIComponent(quoteId)}`

export function readConfirmation(scope: string, quoteId: string): Confirmation | undefined {
  const entry = sessionStorage.getItem(storageKey(scope, quoteId))
  if (!entry) return
  const saved = JSON.parse(entry) as (Partial<Confirmation> & { quoteRejection?: unknown }) | null
  const input = saved?.input
  const rejectionCode = saved?.rejectionCode ?? saved?.quoteRejection
  if (input && typeof input.rateId === 'string' && dbIdPattern.test(input.rateId)
    && typeof input.bookingKey === 'string' && uuidPattern.test(input.bookingKey)
    && (input.occurrenceId === undefined || (typeof input.occurrenceId === 'string' && dbIdPattern.test(input.occurrenceId)))
    && (saved.phase === 'draft' || saved.phase === 'sent')
    && (rejectionCode === undefined || isBookingRejection(rejectionCode))
    && (saved.shipmentId === undefined || (typeof saved.shipmentId === 'string' && dbIdPattern.test(saved.shipmentId)))) {
    return { input, phase: saved.phase, shipmentId: saved.shipmentId, rejectionCode }
  }
  throw new Error('Invalid confirmation record')
}

export function prepareConfirmation(scope: string, quoteId: string, rateId: string, occurrenceId?: string): Confirmation {
  const saved = readConfirmation(scope, quoteId)
  if (saved && saved.input.occurrenceId !== occurrenceId) throw new Error('Quote occurrence changed')
  if (saved && (saved.phase === 'sent' || saved.input.rateId === rateId)) return saved

  const next: Confirmation = { phase: 'draft', input: {
    rateId, bookingKey: crypto.randomUUID(), ...(occurrenceId === undefined ? {} : { occurrenceId }),
  } }
  saveConfirmation(scope, quoteId, next)
  return next
}

export function saveConfirmation(scope: string, quoteId: string, confirmation: Confirmation) {
  sessionStorage.setItem(storageKey(scope, quoteId), JSON.stringify(confirmation))
}

export function clearPreviewConfirmation(scope: string, quoteId: string) {
  sessionStorage.removeItem(storageKey(scope, quoteId))
}
