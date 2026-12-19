import { ApiError, apiClient } from '@/services/api-client'
import { ghnOrderFeesSchema, type GhnOrderFees } from './ghn-fees'
import type { BookingInput, DbId, PageShipments, ShipmentDetail, ShipmentFilters } from './shipment.types'

export interface ShipmentService {
  list(filters: ShipmentFilters, signal?: AbortSignal): Promise<PageShipments>
  detail(id: DbId, signal?: AbortSignal): Promise<ShipmentDetail>
  ghnFees?(id: DbId, signal?: AbortSignal): Promise<GhnOrderFees>
  book(input: BookingInput): Promise<ShipmentDetail>
}

export function createShipmentApiService(bookingTimeoutMs = 20_000): ShipmentService {
  return {
    list({ page, pageSize, carrier, shipmentStatus, createdFrom, createdTo }, signal) {
      const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
      if (carrier) query.set('carrier', carrier)
      if (shipmentStatus) query.set('shipmentStatus', shipmentStatus)
      if (createdFrom) query.set('createdFrom', createdFrom)
      if (createdTo) query.set('createdTo', createdTo)
      return apiClient.request<PageShipments>(`/shipments?${query}`, { signal })
    },
    detail(id, signal) {
      return apiClient.request<ShipmentDetail>(`/shipments/${encodeURIComponent(id)}`, { signal })
    },
    async ghnFees(id, signal) {
      return ghnOrderFeesSchema.parse(await apiClient.request<unknown>(`/shipments/${encodeURIComponent(id)}/ghn-fees`, { signal }))
    },
    async book(input) {
      const shipment = await apiClient.request<ShipmentDetail | null>('/shipments/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
        timeoutMs: bookingTimeoutMs,
      })
      if (!shipment || typeof shipment.id !== 'string' || !/^-?\d+$/.test(shipment.id)
        || shipment.bookingKey !== input.bookingKey || shipment.rateId !== input.rateId
        || typeof shipment.vietgoTrackingCode !== 'string' || !shipment.vietgoTrackingCode.trim()
        || !['PENDING', 'UNKNOWN', 'FAILED', 'SUCCESS'].includes(shipment.bookingStatus)
        || !Array.isArray(shipment.bookingAttempts)
        || (shipment.bookingStatus === 'SUCCESS' && (typeof shipment.carrierTrackingCode !== 'string' || !shipment.carrierTrackingCode.trim()))) {
        throw new ApiError('invalid_response', 'Booking response did not confirm the submitted request.')
      }
      return shipment
    },
  }
}

export const shipmentApiService = createShipmentApiService()

export function shipmentErrorCode(error: unknown) {
  if (!(error instanceof ApiError)) return undefined
  const details = error.details as { error?: { code?: unknown } } | undefined
  const code = details?.error?.code
  return typeof code === 'string' ? code : undefined
}

export function shipmentErrorText(error: unknown) {
  return shipmentErrorMessage(shipmentErrorCode(error))
}

export function shipmentErrorMessage(code?: string) {
  switch (code) {
    case 'UNAUTHENTICATED': return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
    case 'FORBIDDEN': return 'Bạn không có quyền truy cập dữ liệu này.'
    case 'NOT_FOUND': return 'Không tìm thấy dữ liệu được yêu cầu.'
    case 'BOOKING_UNAVAILABLE': return 'Tạo vận đơn đang tạm thời chưa khả dụng. Bạn có thể quay lại báo giá.'
    case 'QUOTE_EXPIRED': return 'Báo giá đã hết hạn. Vui lòng lấy báo giá mới.'
    case 'RATE_NOT_BOOKABLE': return 'Dịch vụ này không thể dùng để tạo vận đơn. Vui lòng chọn lại dịch vụ hoặc lấy báo giá mới.'
    case 'BOOKING_KEY_CONFLICT': return 'Lần xác nhận này không khớp với yêu cầu đã lưu.'
    case 'CONFLICT': return 'Kỳ gửi đã có yêu cầu đặt vận đơn.'
    default: return 'Vui lòng kiểm tra kết nối và thử tải lại.'
  }
}
