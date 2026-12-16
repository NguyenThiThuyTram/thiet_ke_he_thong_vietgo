import { expect, it } from 'vitest'
import { bookingLimit } from './booking-limits'
it('keeps booking unavailable by default', () => {
  for (const carrier of ['GHN', 'GHTK'] as const) {
    expect(bookingLimit(carrier)).toBeTruthy()
  }
})
