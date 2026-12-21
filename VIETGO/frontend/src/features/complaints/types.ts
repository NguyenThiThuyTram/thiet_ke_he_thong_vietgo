import type { BookingStatus, ComplaintStatus, ShipmentStatus } from '@/components/domain'

export type { ComplaintStatus }
export type DbId = string
export type Carrier = 'GHN' | 'GHTK'
export interface Page<T> { items: T[]; page: number; pageSize: number; total: number }
export interface Shipment {
  id: DbId; vietgoTrackingCode: string; carrierTrackingCode: string | null; carrier: Carrier
  rateId: DbId; bookingKey: string; bookingStatus: BookingStatus; shipmentStatus: ShipmentStatus | null
  confirmedShippingFee: string | null; confirmedTotalFee: string | null; codAmount: string
  statusUpdatedAt: string | null; createdAt: string
}

export const categories = { DELAYED: 'Giao hàng chậm', LOST: 'Thất lạc hàng hóa', DAMAGED: 'Hư hỏng hàng hóa', OTHER: 'Khác' } as const
export type Category = keyof typeof categories
export const defaultSubject = (category: Category) => category === 'OTHER' ? 'Khiếu nại vận chuyển' : categories[category]
export const complaintStatuses = {
  OPEN: 'Mới tiếp nhận', IN_REVIEW: 'Đang xem xét', WAITING_CUSTOMER: 'Chờ khách hàng bổ sung',
  WAITING_CARRIER: 'Chờ kết quả từ hãng', RESOLVED: 'Đã giải quyết', REJECTED: 'Đã từ chối', CLOSED: 'Đã đóng',
} satisfies Record<ComplaintStatus, string>
export const forwardingStatuses = {
  NOT_SENT: 'Chưa chuyển tiếp', PENDING: 'Đang chuyển tiếp', SENT: 'Đã chuyển tiếp',
  UNKNOWN: 'Chưa xác định kết quả', FAILED: 'Chuyển tiếp thất bại',
} as const
export interface ComplaintInput { shipmentId: DbId; category: Category; subject?: string; description: string }
export interface Complaint extends Required<ComplaintInput> {
  id: DbId; code: string; status: ComplaintStatus; forwardingStatus: keyof typeof forwardingStatuses
  updatedAt?: string; vietgoTrackingCode?: string; assignedToName?: string | null
  forwardingMethod: 'GHN_API' | 'GHTK_MANUAL'; carrierTicketId: string | null; assignedToUserId: DbId | null; createdAt: string
}
export interface History {
  id: DbId; actorType: 'CUSTOMER' | 'ADMIN' | 'SYSTEM' | 'CARRIER'; actorUserId: DbId | null
  source?: string; reference?: string; resolutionId?: string; evidenceId?: string; assigneeId?: string
  verification?: boolean; sufficient?: boolean
  eventType: string; fromStatus: ComplaintStatus | null; toStatus: ComplaintStatus | null
  message: string | null; actualForwardingChannel?: string | null; occurredAt: string
}
export interface Evidence {
  id: DbId; fileName: string; mimeType: 'application/pdf' | 'image/jpeg' | 'image/png'
  fileSizeBytes: string; note: string | null; uploadedAt: string
}
export interface ComplaintDetail {
  ticket: Complaint; history: History[]; evidence: Evidence[]
  apiForwarding?: { available: boolean; reasons: string[] }
}
export type ComplaintAction = 'ASSIGN' | 'START_REVIEW' | 'REQUEST_INFORMATION' | 'MARK_RESOLVED' | 'MARK_REJECTED' | 'CLOSE'
export interface ActionInput { action: ComplaintAction; startReview?: boolean; completed?: boolean; resolutionId?: string; assignedToUserId?: DbId; message?: string }
export interface CarrierUpdate { sufficient: boolean; message: string; source: string; reference?: string; occurredAt: string }
