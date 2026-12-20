import { beforeEach, expect, it } from 'vitest'
import { prepareConfirmation, readConfirmation, saveConfirmation } from './booking-confirmation'
import { linkedHandoff, readHandoff, saveHandoff, settleHandoff } from './booking-handoff'
import { createPreviewQuote } from './shipment.fixtures'

const scope = 'api:11'

function selection(quoteId: string, occurrenceId?: string) {
  const { input, result } = createPreviewQuote('success', Date.now())
  result.id = quoteId
  const rate = result.rates[0]!
  return { input: { ...input, occurrenceId }, result, rate, rateId: rate.id, quoteId, isMock: false }
}

beforeEach(() => sessionStorage.clear())

it('settles only the quote that completed and keeps the other submitted handoff and original key', () => {
  const first = selection('21')
  const second = selection('22')
  saveHandoff(scope, first)
  saveHandoff(scope, second)
  const sent = [first, second].map(value => {
    const draft = prepareConfirmation(scope, value.quoteId, value.rateId)
    saveConfirmation(scope, value.quoteId, { ...draft, phase: 'sent' })
    return draft.input
  })

  settleHandoff(scope, first.quoteId, sent[1]!, true)
  expect(readHandoff(scope, first.quoteId)?.quoteId).toBe(first.quoteId)
  settleHandoff(scope, first.quoteId, sent[0]!, true)
  expect(readHandoff(scope, first.quoteId)).toBeUndefined()
  expect(readHandoff(scope, second.quoteId)?.quoteId).toBe(second.quoteId)
  expect(readConfirmation(scope, second.quoteId)?.input).toEqual(sent[1])
  expect(readHandoff('api:12', second.quoteId)).toBeUndefined()
})

it('releases the occurrence link on failure while retaining the quote for editing', () => {
  const saved = selection('21', '42')
  saveHandoff(scope, saved)
  const draft = prepareConfirmation(scope, saved.quoteId, saved.rateId, '42')
  saveConfirmation(scope, saved.quoteId, { ...draft, phase: 'sent' })

  expect(linkedHandoff(scope, '42')?.quoteId).toBe(saved.quoteId)
  expect(readHandoff(scope, saved.quoteId, '43')).toBeUndefined()
  settleHandoff(scope, saved.quoteId, draft.input, false)
  expect(linkedHandoff(scope, '42')).toBeUndefined()
  expect(readHandoff(scope, saved.quoteId, '42')?.quoteId).toBe(saved.quoteId)
})
