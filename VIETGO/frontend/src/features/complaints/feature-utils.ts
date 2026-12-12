import { ApiError } from '@/services/api-client'

const messages: Record<number, string> = {
  400: 'Dữ liệu không hợp lệ. Hãy kiểm tra các trường đã nhập.', 401: 'Phiên đã hết hạn. Vui lòng đăng nhập lại.',
  403: 'Bạn không có quyền thực hiện thao tác này.', 404: 'Không tìm thấy dữ liệu hoặc API chưa được tích hợp.',
  409: 'Dữ liệu đã thay đổi hoặc thao tác đã được ghi nhận. Hãy kiểm tra lại trước khi gửi.',
  422: 'Ticket hoặc vận đơn chưa đáp ứng điều kiện cho thao tác này.',
}

export function errorText(error: unknown) {
  if (error instanceof ApiError) {
    const details = error.details as { error?: { code?: unknown } } | undefined
    if (details?.error?.code === 'IDEMPOTENCY_KEY_CONFLICT') return 'Mã lần gửi đã được dùng cho một yêu cầu khác. Hãy kiểm tra danh sách và đối chiếu nội dung trước khi gửi lại.'
    if (details?.error?.code === 'INVALID_COMPLAINT_TRANSITION') return 'Không thể chuyển trạng thái với dữ liệu hiện tại. Hãy tải lại chi tiết và kiểm tra căn cứ xử lý.'
    if (error.status && messages[error.status]) return messages[error.status]
    if (error.kind === 'network' || error.kind === 'timeout') return 'Kết nối bị gián đoạn. Chưa xác nhận được kết quả yêu cầu.'
    return 'Dịch vụ chưa thể hoàn tất yêu cầu. Vui lòng thử lại sau.'
  }
  return error instanceof Error ? error.message : 'Không thể hoàn tất thao tác.'
}

export const queryPolicy = { retry: false, gcTime: 0 } as const
export const formatDate = (date: string | null) => date && Number.isFinite(new Date(date).getTime())
  ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(date)) : 'Chưa xác định'
export const formatInteger = (value: string | null) => value !== null && /^\d+$/.test(value) ? BigInt(value).toLocaleString('vi-VN') : 'Chưa xác định'
