import { expect, it } from 'vitest'
import { bookingLimit } from './booking-limits'
it('keeps booking unavailable until the real adapter is integrated', () => {
  for (const carrier of ['GHN', 'GHTK'] as const) {
    expect(bookingLimit(carrier)).toBeTruthy()
  }
})
