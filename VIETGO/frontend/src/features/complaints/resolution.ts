import type { ComplaintDetail } from './types'

export function currentResolution(history: ComplaintDetail['history']) {
  const result = [...history].reverse().find(event => event.eventType === 'RESOLVED')
  const confirmation = result && history.find(event => event.eventType === 'SHOP_CONFIRMED' && event.resolutionId === result.id)
  return { result, confirmation }
}
