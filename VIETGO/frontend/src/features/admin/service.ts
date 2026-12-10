import { env } from '@/config/env'
import { apiClient, ApiError } from '@/services/api-client'
import { demoPage, demoShipments } from '../complaints/demo'
import { jsonPost } from '../complaints/service'
import type { Page, Shipment } from '../complaints/types'
import type { BookingAttempt, DashboardSummary, IntegrationIssue, ShipmentDetail, VerificationInput, VerificationResult } from './types'

const issues: IntegrationIssue[] = [
  { carrier: 'GHN', operation: 'BOOKING', code: 'BOOKING_UNKNOWN', message: 'Kết quả booking chưa xác định.', occurredAt: '2026-12-09T07:00:00Z', referenceId: '42' },
  { carrier: 'GHTK', operation: 'QUOTE', code: 'CARRIER_TIMEOUT', message: 'Hãng chưa phản hồi báo giá trong thời gian chờ.', occurredAt: '2026-12-09T06:00:00Z', referenceId: '30' },
  { carrier: 'GHN', operation: 'TRACKING', code: 'TRACKING_ERROR', message: 'Lần đồng bộ theo dõi gần nhất ghi nhận lỗi.', occurredAt: '2026-12-09T05:45:00Z', referenceId: '44' },
]
const demoAttempts = new Map<string, BookingAttempt[]>()

function demoDetail(id: string): ShipmentDetail {
  const shipment = demoShipments.find((row) => row.id === id)
  if (!shipment) throw new ApiError('http', 'Shipment not found', 404)
  const contact = { name: 'Tài khoản demo', phone: '0900000000', address: 'Địa chỉ minh họa', provinceCode: '79', wardCode: '1' }
  const bookingAttempts = demoAttempts.get(id) ?? [{ id: shipment.id, attemptNo: 1, status: shipment.bookingStatus,
    carrierReference: null, errorCode: null, attemptedAt: shipment.createdAt, completedAt: null }]
  return {
    ...shipment, ownerUserId: '1', quoteRequestId: shipment.rateId, payer: 'SHOP', sender: contact, receiver: { ...contact, name: 'Người nhận demo' },
    parcel: { weightGrams: 500, description: 'Kiện demo', lengthCm: 30, widthCm: 20, heightCm: 10 },
    selectedRate: { id: shipment.rateId, carrier: shipment.carrier, serviceCode: 'DEMO', serviceName: 'Giao tiêu chuẩn',
      shippingFee: shipment.confirmedShippingFee, surchargeFee: null, serviceFee: null, totalFee: shipment.confirmedTotalFee },
    cod: { shipmentId: id, amount: shipment.codAmount, dataStatus: 'PENDING', status: null, carrierStatus: null, source: null, updatedAt: null },
    tracking: { shipmentId: id, shipmentStatus: shipment.shipmentStatus, statusUpdatedAt: shipment.statusUpdatedAt, syncStatus: null, lastCheckedAt: null, lastError: null },
    bookingAttempts: structuredClone(bookingAttempts), updatedAt: shipment.statusUpdatedAt,
  }
}

export function validateVerification(input: VerificationInput): VerificationInput {
  if (input.method === 'CARRIER_LOOKUP') return { method: input.method }
  const evidenceNote = input.evidenceNote.trim()
  const carrierTrackingCode = input.carrierTrackingCode?.trim()
  const carrierReference = input.carrierReference?.trim()
  if (!evidenceNote) throw new Error('Vui lòng ghi nguồn và căn cứ xác minh.')
  if (input.confirmedOutcome !== 'SUCCESS' && input.confirmedOutcome !== 'FAILED') throw new Error('Hãy chọn kết quả xác minh.')
  if (input.confirmedOutcome === 'SUCCESS' && !carrierTrackingCode) throw new Error('Cần mã vận đơn hãng khi xác nhận đã tạo.')
  if ([carrierTrackingCode, carrierReference].some((item) => item && [...item].length > 100)) throw new Error('Mã vận đơn hoặc mã tham chiếu tối đa 100 ký tự.')
  return { method: input.method, confirmedOutcome: input.confirmedOutcome, evidenceNote,
    ...(input.confirmedOutcome === 'SUCCESS' && carrierTrackingCode ? { carrierTrackingCode } : {}), ...(carrierReference ? { carrierReference } : {}) }
}

export const adminService = {
  async dashboard(signal?: AbortSignal): Promise<DashboardSummary> {
    if (env.apiMode === 'api') return apiClient.request<DashboardSummary>('/admin/dashboard', { signal })
    return { shipmentCount: demoShipments.length, pendingBookingCount: demoShipments.filter((row) => row.bookingStatus === 'PENDING').length,
      unknownBookingCount: demoShipments.filter((row) => row.bookingStatus === 'UNKNOWN').length,
      integrationErrorCount: issues.filter((row) => row.code !== 'BOOKING_UNKNOWN').length }
  },
  async shipments(page: number, signal?: AbortSignal) {
    return env.apiMode === 'mock' ? demoPage(demoShipments, page) : apiClient.request<Page<Shipment>>(`/admin/shipments?page=${page}&pageSize=20`, { signal })
  },
  async issues(page: number, signal?: AbortSignal) {
    return env.apiMode === 'mock' ? demoPage(issues, page) : apiClient.request<Page<IntegrationIssue>>(`/admin/integration-issues?page=${page}&pageSize=20`, { signal })
  },
  async shipment(id: string, signal?: AbortSignal) {
    return env.apiMode === 'mock' ? demoDetail(id) : apiClient.request<ShipmentDetail>(`/admin/shipments/${encodeURIComponent(id)}`, { signal })
  },
  async verify(id: string, input: VerificationInput): Promise<VerificationResult> {
    const body = validateVerification(input)
    if (env.apiMode === 'api') return apiClient.request<VerificationResult>(`/admin/shipments/${encodeURIComponent(id)}/booking-verifications`, jsonPost(body))
    const shipment = demoShipments.find((row) => row.id === id)
    if (!shipment || shipment.bookingStatus !== 'UNKNOWN') throw new ApiError('http', 'Booking không còn UNKNOWN', 409)
    const verifiedAt = new Date().toISOString()
    if (body.method === 'CARRIER_LOOKUP') return { verificationStatus: 'UNRESOLVED', method: body.method, shipment: demoDetail(id), verifiedAt, evidenceReference: null, message: 'Demo không có kết quả tra cứu từ hãng.' }
    const created = body.confirmedOutcome === 'SUCCESS'
    const prior = demoDetail(id).bookingAttempts
    shipment.bookingStatus = body.confirmedOutcome
    shipment.carrierTrackingCode = created ? body.carrierTrackingCode ?? null : null
    demoAttempts.set(id, [...prior, { id: `${id}-verified`, attemptNo: prior.length + 1, status: shipment.bookingStatus, carrierReference: body.carrierReference ?? null,
      errorCode: null, attemptedAt: verifiedAt, completedAt: verifiedAt }])
    return { verificationStatus: created ? 'CONFIRMED_CREATED' : 'CONFIRMED_NOT_CREATED', method: body.method, shipment: demoDetail(id), verifiedAt,
      evidenceReference: body.carrierReference ?? null, message: 'Đã ghi nhận bằng chứng trong dữ liệu demo.' }
  },
}
