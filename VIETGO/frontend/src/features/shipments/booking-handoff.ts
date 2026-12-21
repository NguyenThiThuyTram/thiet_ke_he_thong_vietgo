import { quoteInputSchema, quoteResultSchema, type BookingSelection } from '@/features/quotes/schema'
import { readConfirmation } from './booking-confirmation'
import type { BookingInput } from './shipment.types'

type BookingHandoff = BookingSelection & { localities?: { sender?: string; receiver?: string } }

const prefix = (scope: string) => `vietgo:booking-handoff:${scope}`
const quoteKey = (scope: string, quoteId: string) => `${prefix(scope)}:quote:${quoteId}`
const occurrenceKey = (scope: string, occurrenceId: string) => `${prefix(scope)}:occurrence:${occurrenceId}`
const legacyKey = (scope: string, occurrenceId?: string) => `${prefix(scope)}${occurrenceId ? `:repeat:${occurrenceId}` : ''}`

function parseHandoff(entry: string | null, occurrenceId?: string): BookingHandoff | undefined {
  try {
    const saved = JSON.parse(entry ?? 'null') as BookingHandoff | null
    if (!saved) return
    const result = quoteResultSchema.parse(saved.result)
    const rate = result.rates.find(item => item.id === saved.rateId)
    const input = quoteInputSchema.parse(saved.input)
    if (!rate || saved.quoteId !== result.id || saved.isMock || input.occurrenceId !== occurrenceId) return
    return { ...saved, result, rate, input, localities: {
      sender: typeof saved.localities?.sender === 'string' ? saved.localities.sender : undefined,
      receiver: typeof saved.localities?.receiver === 'string' ? saved.localities.receiver : undefined,
    } }
  } catch { return undefined }
}

export function readHandoff(scope: string, quoteId: string, occurrenceId?: string) {
  try {
    const saved = parseHandoff(sessionStorage.getItem(quoteKey(scope, quoteId)), occurrenceId)
      ?? parseHandoff(sessionStorage.getItem(legacyKey(scope, occurrenceId)), occurrenceId)
    if (saved?.quoteId === quoteId) return saved
  } catch { return undefined }
}

export function linkedHandoff(scope: string, occurrenceId?: string) {
  try {
    const id = occurrenceId ? sessionStorage.getItem(occurrenceKey(scope, occurrenceId)) : null
    return id ? readHandoff(scope, id, occurrenceId) : parseHandoff(sessionStorage.getItem(legacyKey(scope, occurrenceId)), occurrenceId)
  } catch { return undefined }
}

export function saveHandoff(scope: string, handoff: BookingHandoff) {
  sessionStorage.setItem(quoteKey(scope, handoff.quoteId), JSON.stringify(handoff))
  if (handoff.input.occurrenceId) sessionStorage.setItem(occurrenceKey(scope, handoff.input.occurrenceId), handoff.quoteId)
}

// A terminal result may arrive after the user has already started another booking.
export function settleHandoff(scope: string, quoteId: string, input: BookingInput, succeeded: boolean) {
  const confirmation = readConfirmation(scope, quoteId)
  if (confirmation?.phase !== 'sent' || confirmation.input.bookingKey !== input.bookingKey
    || confirmation.input.rateId !== input.rateId || confirmation.input.occurrenceId !== input.occurrenceId) return
  const occurrenceId = input.occurrenceId
  const oldKey = legacyKey(scope, occurrenceId)
  const legacy = parseHandoff(sessionStorage.getItem(oldKey), occurrenceId)
  if (legacy?.quoteId === quoteId && (succeeded || occurrenceId)) {
    if (!succeeded) {
      const key = quoteKey(scope, quoteId)
      if (sessionStorage.getItem(key) === null) sessionStorage.setItem(key, JSON.stringify(legacy))
    }
    sessionStorage.removeItem(oldKey)
  }
  if (succeeded) sessionStorage.removeItem(quoteKey(scope, quoteId))
  if (occurrenceId && sessionStorage.getItem(occurrenceKey(scope, occurrenceId)) === quoteId) {
    sessionStorage.removeItem(occurrenceKey(scope, occurrenceId))
  }
}
