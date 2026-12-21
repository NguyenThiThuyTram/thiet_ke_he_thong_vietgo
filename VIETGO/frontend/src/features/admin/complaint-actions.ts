import type { ComplaintAction, ComplaintDetail } from '../complaints/types'

export function availableActions({ ticket, history }: ComplaintDetail): ComplaintAction[] {
  switch (ticket.status) {
    case 'OPEN': case 'WAITING_CUSTOMER': return ['START_REVIEW']
    case 'IN_REVIEW': return ['REQUEST_INFORMATION']
    case 'WAITING_CARRIER': {
      let lastForward = -Infinity
      for (const item of history) {
        if (item.eventType === 'FORWARDED' || item.eventType === 'FORWARDED_MANUAL') {
          lastForward = Math.max(lastForward, Date.parse(item.occurredAt))
        }
      }
      const hasResult = history.some((item) => item.eventType === 'CARRIER_RESPONSE'
        && Date.parse(item.occurredAt) >= lastForward)
      return ticket.forwardingStatus === 'SENT' && hasResult ? ['REQUEST_INFORMATION', 'MARK_RESOLVED', 'MARK_REJECTED'] : ['REQUEST_INFORMATION']
    }
    case 'RESOLVED': case 'REJECTED': return ['CLOSE']
    default: return []
  }
}
