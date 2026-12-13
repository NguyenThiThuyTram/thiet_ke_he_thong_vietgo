import { expect, it } from 'vitest'
import { acceptanceBookingLimit } from './booking-limits'
it('keeps explicitly separate Demo and normal integration callbacks unchanged', () => {
  for (const carrier of ['GHN', 'GHTK'] as const) {
    expect(acceptanceBookingLimit(carrier, true, true)).toBeUndefined()
    expect(acceptanceBookingLimit(carrier, false, false)).toBeUndefined()
    expect(acceptanceBookingLimit(carrier, true, false)).toBeTruthy()
  }
})
