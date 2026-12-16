import { QuotesPage } from './QuotesPage'
import { bookingLimit, bookingRateIssue } from './booking-limits'
import type { BookingSelection, QuoteInput } from './schema'

// Official Auth owns the token provider. No local JWT broker or second address source.
export function QuotesRoute({ onSelectRate, prefill }: { onSelectRate?: (selection: BookingSelection) => void; prefill?: QuoteInput }) {
  return <QuotesPage initialInput={prefill} onSelectRate={selection => {
    if (bookingLimit(selection.rate.carrier) || selection.isMock || selection.result.id !== selection.quoteId) return
    const rate = selection.result.rates.find(item => item.id === selection.rateId)
    if (!rate || bookingRateIssue(rate, selection.result, selection.input)) return
    onSelectRate?.({ ...selection, rate })
  }}/>
}
