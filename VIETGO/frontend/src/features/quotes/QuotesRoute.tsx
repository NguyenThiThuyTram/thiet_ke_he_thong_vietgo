import { QuotesPage } from './QuotesPage'
import { bookingLimit } from './booking-limits'
import { canSelect, type BookingSelection, type QuoteInput } from './schema'

// Official Auth owns the token provider. No local JWT broker or second address source.
export function QuotesRoute({ onSelectRate, prefill }: { onSelectRate?: (selection: BookingSelection) => void; prefill?: QuoteInput }) {
  return <QuotesPage initialInput={prefill} onSelectRate={selection => {
    if (bookingLimit(selection.rate.carrier) || selection.isMock || !canSelect(selection.rate)) return
    onSelectRate?.(selection)
  }}/>
}
