import { Badge } from '@/components/ui'
import { complaintStatuses, forwardingStatuses, type ComplaintStatus, type Complaint, type Shipment } from './types'

const colors = {
  blue: ['#DBEAFE', '#1D4ED8'], indigo: ['#E0E7FF', '#4338CA'], amber: ['#FEF3C7', '#92400E'],
  orange: ['#FFEDD5', '#C2410C'], green: ['#DCFCE7', '#15803D'], red: ['#FEE2E2', '#B91C1C'],
  gray: ['#E2E8F0', '#475569'], neutral: ['#F1F5F9', '#475569'],
} as const
const palette = {
  OPEN: 'blue', IN_REVIEW: 'indigo', WAITING_CUSTOMER: 'amber', WAITING_CARRIER: 'orange',
  RESOLVED: 'green', REJECTED: 'red', CLOSED: 'gray', NOT_SENT: 'neutral', SENT: 'green',
  PENDING: 'blue', FAILED: 'red', UNKNOWN: 'amber', SUCCESS: 'green', NEUTRAL: 'neutral',
} as const
type Status = keyof typeof palette
const booking = { SUCCESS: 'Tạo đơn thành công', PENDING: 'Đang xử lý', FAILED: 'Tạo đơn thất bại', UNKNOWN: 'Chưa xác định' }

export function StatusBar({ status, percent }: { status: Status; percent: number }) {
  return <span className="block h-full rounded-full" style={{ backgroundColor: colors[palette[status]][1], width: percent + '%' }} />
}

export function StatusMark({ status, label, dotOnly = false }: { status: Status; label?: string; dotOnly?: boolean }) {
  const [backgroundColor, color] = colors[palette[status]]
  const dot = <span aria-hidden="true" style={{ backgroundColor: color }} className="inline-block size-2 shrink-0 rounded-full" />
  if (dotOnly) return dot
  return <Badge className="w-fit gap-1.5" style={{ backgroundColor, color }}>{dot}{label}</Badge>
}
export function ComplaintBadge({ status }: { status: ComplaintStatus }) {
  return <StatusMark status={status} label={complaintStatuses[status]} />
}
export function ForwardBadge({ status }: { status: Complaint['forwardingStatus'] }) {
  return <StatusMark status={status} label={forwardingStatuses[status]} />
}
export function BookingStatusBadge({ status }: { status: Shipment['bookingStatus'] }) {
  return <StatusMark status={status} label={booking[status]} />
}
