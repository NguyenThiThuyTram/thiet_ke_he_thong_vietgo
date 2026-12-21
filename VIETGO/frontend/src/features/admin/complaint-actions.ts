import type { ComplaintAction, ComplaintDetail } from '../complaints/types'

export function currentReply(history: ComplaintDetail['history']) {
  const last = [...history].reverse().find(event =>
    ['FORWARDED', 'FORWARDED_MANUAL', 'CARRIER_WAIT_RESUMED'].includes(event.eventType))
  return last && [...history].reverse().find(event => event.eventType === 'CARRIER_RESPONSE'
    && Date.parse(event.occurredAt) >= Date.parse(last.occurredAt))
}

export function availableActions({ ticket, history }: ComplaintDetail): ComplaintAction[] {
  if (ticket.status === 'CLOSED' || ticket.forwardingStatus === 'PENDING') return []
  if (!ticket.assignedToUserId) return ['ASSIGN']
  if (ticket.forwardingStatus === 'UNKNOWN') return []
  const reply = currentReply(history)
  const sufficient = reply && reply.sufficient !== false
  switch (ticket.status) {
    case 'OPEN': case 'REJECTED': return ['START_REVIEW']
    case 'WAITING_CUSTOMER': {
      const requested = history.map(item => item.toStatus).lastIndexOf('WAITING_CUSTOMER')
      return requested >= 0 && history.slice(requested + 1).some(item => item.actorType === 'CUSTOMER'
        && ['CUSTOMER_UPDATE', 'EVIDENCE_ADDED'].includes(item.eventType)) ? ['START_REVIEW'] : []
    }
    case 'IN_REVIEW': return ticket.forwardingStatus !== 'SENT' || sufficient
      ? ['REQUEST_INFORMATION', 'MARK_RESOLVED', 'MARK_REJECTED'] : ['REQUEST_INFORMATION']
    case 'WAITING_CARRIER': return ticket.forwardingStatus === 'SENT' && sufficient
      ? ['MARK_RESOLVED', 'MARK_REJECTED'] : []
    case 'RESOLVED': {
      const result = [...history].reverse().find(event => event.eventType === 'RESOLVED')
      return result && history.some(event => event.eventType === 'SHOP_CONFIRMED' && event.resolutionId === result.id)
        ? ['CLOSE'] : []
    }
    default: return []
  }
}
