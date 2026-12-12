import { ApiError } from '@/services/api-client'
import { categories, defaultSubject, type ActionInput, type CarrierUpdate, type Complaint, type ComplaintDetail, type ComplaintInput, type ComplaintStatus, type Evidence, type History, type Page, type Shipment } from './types'

const date = '2026-12-09T04:20:00Z'
export const demoShipments: Shipment[] = Array.from({ length: 23 }, (_, index) => ({
  id: `${index + 41}`, vietgoTrackingCode: `VG-${1041 + index}`, carrierTrackingCode: index === 1 ? null : `VC${1041 + index}`,
  carrier: index % 2 ? 'GHN' : 'GHTK', rateId: `${index + 31}`, bookingKey: `demo-booking-${index + 1}`,
  bookingStatus: index === 1 ? 'UNKNOWN' : index === 2 ? 'PENDING' : 'SUCCESS', shipmentStatus: index === 1 || index === 2 ? null : 'IN_TRANSIT',
  confirmedShippingFee: index === 1 ? null : '25000', confirmedTotalFee: index === 1 ? null : '30000', codAmount: index === 1 ? '0' : '350000',
  statusUpdatedAt: index === 1 ? null : date, createdAt: date,
}))

const exampleTickets = [
  { status: 'OPEN', category: 'DELAYED', description: 'Vận đơn đã quá ngày dự kiến giao. Nhờ CSKH kiểm tra với hãng.' },
  { status: 'WAITING_CUSTOMER', category: 'DAMAGED', description: 'Kiện hàng có dấu hiệu hư hỏng khi nhận.' },
  { status: 'WAITING_CARRIER', category: 'LOST', description: 'Vận đơn chưa có cập nhật sau khi bàn giao cho hãng.' },
  { status: 'CLOSED', category: 'OTHER', description: 'Đã hoàn tất đối chiếu thông tin vận đơn.' },
] as const satisfies readonly { status: ComplaintStatus; category: Complaint['category']; description: string }[]
const rows: ComplaintDetail[] = demoShipments.slice(0, 22).map((shipment, index) => {
  const entry = exampleTickets[index % exampleTickets.length] ?? exampleTickets[0]
  const sent = entry.status === 'WAITING_CARRIER' || entry.status === 'CLOSED'
  const ticket: Complaint = {
    id: `${81 + index}`, code: `VG-C-${81 + index}`, shipmentId: shipment.id,
    category: entry.category, subject: categories[entry.category], description: entry.description, status: entry.status,
    forwardingMethod: shipment.carrier === 'GHN' ? 'GHN_API' : 'GHTK_MANUAL', forwardingStatus: sent ? 'SENT' : 'NOT_SENT',
    carrierTicketId: null, assignedToUserId: null, createdAt: date,
  }
  const history: History[] = [{ id: `${index}-created`, actorType: 'CUSTOMER', actorUserId: '1', eventType: 'CREATED', fromStatus: null, toStatus: 'OPEN', message: null, occurredAt: date }]
  if (entry.status === 'WAITING_CUSTOMER') history.push({ id: `${index}-requested`, actorType: 'ADMIN', actorUserId: '2', eventType: 'INFO_REQUESTED', fromStatus: 'IN_REVIEW', toStatus: 'WAITING_CUSTOMER', message: 'Vui lòng bổ sung ảnh bưu kiện khi nhận.', occurredAt: '2026-12-09T05:00:00Z' })
  if (sent) history.push({ id: `${index}-sent`, actorType: 'ADMIN', actorUserId: '2', eventType: 'FORWARDED_MANUAL', fromStatus: 'IN_REVIEW', toStatus: 'WAITING_CARRIER', message: 'Hãng đã xác nhận tiếp nhận.', actualForwardingChannel: 'Kênh hỗ trợ hãng', occurredAt: '2026-12-09T07:00:00Z' })
  return { ticket, history, evidence: [] }
})
const uploads = new Map<string, File>()
const attempts = new Map<string, { id: string; body: string }>()
let nextId = 500
const id = () => `${nextId++}`
const copy = <T>(value: T): T => structuredClone(value)
const fail = (status: number): never => { throw new ApiError('http', 'Yêu cầu demo không hợp lệ', status) }
const lookup = (ticketId: string) => rows.find((row) => row.ticket.id === ticketId) ?? fail(404)

export function demoPage<T>(items: T[], page: number, pageSize = 20): Page<T> {
  return { items: copy(items.slice((page - 1) * pageSize, page * pageSize)), page, pageSize, total: items.length }
}

function history(row: ComplaintDetail, actorType: History['actorType'], eventType: string, message: string | null,
  fromStatus: ComplaintStatus | null = null, toStatus: ComplaintStatus | null = null, occurredAt = new Date().toISOString()) {
  const event = { id: id(), actorType, actorUserId: actorType === 'CUSTOMER' ? '1' : '2', eventType, message, fromStatus, toStatus, occurredAt }
  row.history.push(event)
  return copy(event)
}

export const demoComplaints = {
  list: (page: number, status?: ComplaintStatus) => demoPage(rows.filter(({ ticket }) => !status || ticket.status === status).map(({ ticket }) => ticket), page),
  detail: (ticketId: string) => copy(lookup(ticketId)),
  create(input: ComplaintInput, key: string) {
    const subject = input.subject ?? defaultSubject(input.category)
    const body = JSON.stringify([input.shipmentId, input.category, subject, input.description])
    const existing = attempts.get(key)
    if (existing) return existing.body === body ? copy(lookup(existing.id).ticket) : fail(409)
    const shipment = demoShipments.find((item) => item.id === input.shipmentId) ?? fail(404)
    const ticketId = id()
    const ticket: Complaint = { ...input, subject, id: ticketId,
      code: `VG-C-${ticketId}`, status: 'OPEN', forwardingStatus: 'NOT_SENT', forwardingMethod: shipment.carrier === 'GHN' ? 'GHN_API' : 'GHTK_MANUAL',
      carrierTicketId: null, assignedToUserId: null, createdAt: new Date().toISOString() }
    const row = { ticket, evidence: [], history: [] }
    history(row, 'CUSTOMER', 'CREATED', null, null, 'OPEN')
    rows.unshift(row)
    attempts.set(key, { id: ticketId, body })
    return copy(ticket)
  },
  update(ticketId: string, message: string) {
    const row = lookup(ticketId)
    if (row.ticket.status !== 'WAITING_CUSTOMER') fail(422)
    return history(row, 'CUSTOMER', 'CUSTOMER_UPDATE', message)
  },
  upload(ticketId: string, file: File, note: string) {
    const row = lookup(ticketId)
    if (row.evidence.length >= 5 || row.ticket.status === 'CLOSED') fail(422)
    const evidence: Evidence = { id: id(), fileName: file.name, fileSizeBytes: `${file.size}`, mimeType: file.type as Evidence['mimeType'], note: note || null, uploadedAt: new Date().toISOString() }
    row.evidence.push(evidence)
    uploads.set(`${ticketId}/${evidence.id}`, file)
    history(row, 'CUSTOMER', 'EVIDENCE_ADDED', note || null)
    return copy(evidence)
  },
  download: (ticketId: string, evidenceId: string) => uploads.get(`${ticketId}/${evidenceId}`) ?? fail(404),
  act(ticketId: string, input: ActionInput) {
    const row = lookup(ticketId)
    const previous = row.ticket.status
    const targets: Record<Exclude<ActionInput['action'], 'ASSIGN'>, ComplaintStatus> = {
      START_REVIEW: 'IN_REVIEW', REQUEST_INFORMATION: 'WAITING_CUSTOMER', MARK_RESOLVED: 'RESOLVED', MARK_REJECTED: 'REJECTED', CLOSE: 'CLOSED',
    }
    if (input.action === 'ASSIGN') fail(422)
    const next = targets[input.action as keyof typeof targets]
    const allowed: Record<ComplaintStatus, ComplaintStatus[]> = {
      OPEN: ['IN_REVIEW'], IN_REVIEW: ['WAITING_CUSTOMER'], WAITING_CUSTOMER: ['IN_REVIEW'],
      WAITING_CARRIER: ['WAITING_CUSTOMER', 'RESOLVED', 'REJECTED'], RESOLVED: ['CLOSED'], REJECTED: ['CLOSED'], CLOSED: [],
    }
    if (!allowed[previous].includes(next)) fail(422)
    if (['RESOLVED', 'REJECTED'].includes(next) && !row.history.some((event) => event.eventType === 'CARRIER_RESPONSE')) fail(422)
    history(row, 'ADMIN', input.action, input.message ?? null, previous, next)
    row.ticket.status = next
    return copy(row)
  },
  carrierUpdate: (ticketId: string, input: CarrierUpdate) => history(lookup(ticketId), 'CARRIER', 'CARRIER_RESPONSE', input.message, null, null, input.occurredAt),
}
