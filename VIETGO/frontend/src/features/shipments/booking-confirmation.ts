import type { BookingInput } from './shipment.types'

export interface Confirmation {
  input: BookingInput
  phase: 'draft' | 'sent'
  shipmentId?: string
  quoteRejection?: 'QUOTE_EXPIRED' | 'RATE_NOT_BOOKABLE'
}

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const dbIdPattern = /^-?\d+$/
const storageKey = (scope: string, quoteId: string) => `vietgo:shipment-confirmation:${encodeURIComponent(scope)}:${encodeURIComponent(quoteId)}`

export function readConfirmation(scope: string, quoteId: string): Confirmation | undefined {
  const entry = sessionStorage.getItem(storageKey(scope, quoteId))
  if (!entry) return
  const saved = JSON.parse(entry) as Partial<Confirmation> | null
  const input = saved?.input
  if (input && typeof input.rateId === 'string' && dbIdPattern.test(input.rateId)
    && typeof input.bookingKey === 'string' && uuidPattern.test(input.bookingKey)
    && (input.occurrenceId === undefined || (typeof input.occurrenceId === 'string' && dbIdPattern.test(input.occurrenceId)))
    && (saved.phase === 'draft' || saved.phase === 'sent')
    && (saved.quoteRejection === undefined || saved.quoteRejection === 'QUOTE_EXPIRED' || saved.quoteRejection === 'RATE_NOT_BOOKABLE')
    && (saved.shipmentId === undefined || (typeof saved.shipmentId === 'string' && dbIdPattern.test(saved.shipmentId)))) {
    return saved as Confirmation
  }
  throw new Error('Invalid confirmation record')
}

export function saveConfirmation(scope: string, quoteId: string, confirmation: Confirmation) {
  sessionStorage.setItem(storageKey(scope, quoteId), JSON.stringify(confirmation))
}

export function clearPreviewConfirmation(scope: string, quoteId: string) {
  sessionStorage.removeItem(storageKey(scope, quoteId))
}
