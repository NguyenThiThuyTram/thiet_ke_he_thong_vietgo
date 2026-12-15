import type { Rate } from './schema'

// Booking stays unavailable until a verified carrier booking adapter is integrated.
export function bookingLimit(carrier: Rate['carrier']) {
  switch (carrier) {
    case 'GHN':
    case 'GHTK': return 'Hiện chỉ hỗ trợ báo giá và so sánh cước'
    default: return 'Dịch vụ chưa hỗ trợ tạo vận đơn'
  }
}
