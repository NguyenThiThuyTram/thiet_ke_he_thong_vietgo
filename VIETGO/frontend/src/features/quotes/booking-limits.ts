import type { Rate } from './schema'

// Acceptance is explicitly configured by the integration owner. Demo remains separate.
export function acceptanceBookingLimit(carrier: Rate['carrier'], acceptance: boolean, demo: boolean) {
  if (!acceptance || demo) return undefined
  return carrier === 'GHTK'
    ? 'Hiện chỉ hỗ trợ báo giá và so sánh cước'
    : 'Hỗ trợ tạo vận đơn thử nghiệm GHN Sandbox. Chờ xác minh cấu hình, báo giá Sandbox mới và liên kết với báo giá Production trước khi xác nhận.'
}
