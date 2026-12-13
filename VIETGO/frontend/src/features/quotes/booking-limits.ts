import type { Rate } from './schema'

// Booking stays unavailable until a verified carrier booking adapter is integrated.
export function bookingLimit(carrier: Rate['carrier']) {
  return carrier === 'GHTK'
    ? 'Hiện chỉ hỗ trợ báo giá và so sánh cước'
    : 'Chưa thể tạo đơn GHN sandbox vì kết nối tạo vận đơn với hãng chưa được triển khai.'
}
