import type { ShipmentStatus } from './shipment.types'

export const shipmentOptions: Record<ShipmentStatus, string> = {
  WAITING_PICKUP: 'Chờ lấy hàng', PICKED_UP: 'Đã lấy hàng', IN_TRANSIT: 'Đang vận chuyển',
  OUT_FOR_DELIVERY: 'Đang giao hàng', DELIVERY_FAILED: 'Giao không thành công', REDELIVERY: 'Đã duyệt giao lại',
  RETURNING: 'Đang hoàn hàng', NEEDS_ATTENTION: 'Cần xác minh', DELIVERED: 'Đã giao hàng',
  RETURNED: 'Đã hoàn hàng', CANCELLED: 'Đã hủy',
}
