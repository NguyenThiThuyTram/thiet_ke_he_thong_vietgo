import { apiClient } from '@/services/api-client'
import { jsonPost } from '../complaints/service'
import type { Page, Shipment } from '../complaints/types'
import type { DashboardSummary, MonitoringContext, IntegrationIssue, ShipmentDetail, VerificationInput, VerificationResult } from './types'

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
    return apiClient.request<DashboardSummary>('/admin/dashboard', { signal })
  },
  async shipments(page: number, signal?: AbortSignal, filters = '') {
    return apiClient.request<Page<Shipment> & { bookingCounts: Record<Shipment['bookingStatus'], number> }>(`/admin/shipments?page=${page}&pageSize=20${filters ? '&' + filters : ''}`, { signal })
  },
  async issues(page: number, signal?: AbortSignal, filters = '') {
    return apiClient.request<Page<IntegrationIssue> & { errorCount: number; timeoutCount: number }>(`/admin/integration-issues?page=${page}&pageSize=20${filters ? '&' + filters : ''}`, { signal })
  },
  context(id: string, signal?: AbortSignal) {
    return apiClient.request<MonitoringContext>('/admin/shipments/' + encodeURIComponent(id) + '/monitoring', { signal })
  },
  async shipment(id: string, signal?: AbortSignal) {
    return apiClient.request<ShipmentDetail>(`/admin/shipments/${encodeURIComponent(id)}`, { signal })
  },
  async verify(id: string, input: VerificationInput): Promise<VerificationResult> {
    const body = validateVerification(input)
    return apiClient.request<VerificationResult>(`/admin/shipments/${encodeURIComponent(id)}/booking-verifications`, jsonPost(body))
  },
}
