import type { ComplaintAction, ComplaintDetail } from '../complaints/types'

export function availableActions({ ticket, history }: ComplaintDetail): ComplaintAction[] {
  if (ticket.forwardingStatus === 'PENDING') return []
  switch (ticket.status) {
    case 'OPEN': return ['START_REVIEW']
    case 'WAITING_CUSTOMER': {
      const requested = history.map(item => item.toStatus).lastIndexOf('WAITING_CUSTOMER')
      return requested >= 0 && history.slice(requested + 1).some(item => item.actorType === 'CUSTOMER'
        && ['CUSTOMER_UPDATE', 'EVIDENCE_ADDED'].includes(item.eventType)) ? ['START_REVIEW'] : []
    }
    case 'IN_REVIEW': return ['REQUEST_INFORMATION']
    case 'WAITING_CARRIER': {
      let lastForward = -Infinity
      for (const item of history) {
        if (item.eventType === 'FORWARDED' || item.eventType === 'FORWARDED_MANUAL' || item.eventType === 'CARRIER_WAIT_RESUMED') {
          lastForward = Math.max(lastForward, Date.parse(item.occurredAt))
        }
      }
      const hasResult = Number.isFinite(lastForward) && history.some((item) => item.eventType === 'CARRIER_RESPONSE'
        && Date.parse(item.occurredAt) >= lastForward && Date.parse(item.occurredAt) <= Date.now())
      return ticket.forwardingStatus === 'SENT' && hasResult ? ['REQUEST_INFORMATION', 'MARK_RESOLVED', 'MARK_REJECTED'] : ['REQUEST_INFORMATION']
    }
    case 'RESOLVED': case 'REJECTED': return ['CLOSE']
    default: return []
  }
}
