import type { Money, Payer, Rate } from './shipment.types'

export const missing = 'Chưa có dữ liệu'
export const unknownBookingTitle = 'Đang xác minh kết quả tạo vận đơn'
export const unknownBookingMessage = 'VietGo chưa xác định được kết quả tạo vận đơn từ hãng vận chuyển. Vui lòng kiểm tra lại trạng thái yêu cầu và không tạo lại đơn để tránh phát sinh vận đơn trùng.'
export const formatInteger = new Intl.NumberFormat('vi-VN')
const localTime = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' })

export function formatMoney(value?: Money | null) {
  return value != null && /^\d+$/.test(value) ? `${formatInteger.format(BigInt(value))} ₫` : missing
}

export function formatTime(value?: string | null) {
  return value && Number.isFinite(Date.parse(value)) ? localTime.format(new Date(value)) : missing
}

export const payerLabel = (payer: Payer) => payer === 'SHOP' ? 'Shop trả phí' : 'Người nhận trả phí'

export function formatEta(rate: Rate) {
  if (rate.etaExpectedAt) return formatTime(rate.etaExpectedAt)
  if (rate.etaMinDays != null && rate.etaMaxDays != null) {
    return `${rate.etaMinDays === rate.etaMaxDays ? rate.etaMinDays : `${rate.etaMinDays}–${rate.etaMaxDays}`} ngày`
  }
  if (rate.etaMinDays != null) return `Từ ${rate.etaMinDays} ngày`
  if (rate.etaMaxDays != null) return `Tối đa ${rate.etaMaxDays} ngày`
  return missing
}

export function rateDeadline(rate: Rate) {
  const upperBound = Date.parse(rate.quotedAt) + 15 * 60_000
  if (rate.expiresAt) return Math.min(upperBound, Date.parse(rate.expiresAt))
  return rate.isAvailable ? upperBound : NaN
}

export function formatRateDeadline(rate: Rate) {
  const deadline = rateDeadline(rate)
  return Number.isFinite(deadline) ? formatTime(new Date(deadline).toISOString()) : missing
}
