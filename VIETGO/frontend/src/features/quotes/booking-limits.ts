import { env } from '@/config/env'
import { canSelect, type QuoteInput, type QuoteResult, type Rate } from './schema'

export function bookingLimit(carrier: Rate['carrier']) {
  if (carrier === 'GHTK') return 'GHTK chỉ hỗ trợ báo giá.'
  if (carrier !== 'GHN' || !env.ghnSandboxBookingEnabled) return 'Dịch vụ chưa mở tạo vận đơn.'
}

export function bookingRateIssue(rate: Rate, quote: QuoteResult, input: QuoteInput, now = Date.now()) {
  const limit = bookingLimit(rate.carrier)
  if (limit) return limit
  const attempt = quote.attempts.find(item => item.carrier === rate.carrier)
  if (attempt?.isMock) return 'Báo giá mô phỏng chỉ dùng để tham khảo.'
  if (attempt?.status !== 'SUCCESS' || !canSelect(rate, now)) return 'Báo giá đã hết hạn hoặc không còn khả dụng.'

  const { lengthCm, widthCm, heightCm } = input.parcel
  if (![lengthCm, widthCm, heightCm].every(value => typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 200)) {
    return 'GHN yêu cầu đủ chiều dài, rộng và cao, mỗi chiều tối đa 200 cm. Bổ sung kích thước và lấy báo giá mới.'
  }
}
