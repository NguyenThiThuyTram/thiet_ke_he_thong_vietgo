import type { GhnOrderFees } from './ghn-fees'
import type { Money, Payer, Rate, ShipmentDetail } from './shipment.types'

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

export const payerLabel = (payer: Payer) => payer === 'SHOP' ? 'Người gửi' : 'Người nhận'

const vietGoServiceFee = 1000n

export function formatFeeMoney(value: Money) {
  return `${formatInteger.format(BigInt(value))} đ`
}

function feeAmount(value?: Money | null) {
  return value != null && /^\d+$/.test(value) ? BigInt(value).toString() : null
}

export function quoteFeeDisplay(rate: Rate) {
  const totalFee = feeAmount(rate.totalFee)
  const shippingFee = feeAmount(rate.shippingFee)
  const ghn = rate.carrier === 'GHN'
  return {
    shippingFee: ghn && shippingFee === totalFee ? null : shippingFee,
    insurance: ghn ? null : feeAmount(rate.serviceFee),
    surcharge: ghn ? null : feeAmount(rate.surchargeFee),
    breakdown: ghn ? rate.ghnFeeBreakdown : undefined,
    totalFee,
    vietGoFee: ghn && totalFee !== null ? vietGoServiceFee.toString() : null,
    estimatedTotal: ghn && totalFee !== null ? (BigInt(totalFee) + vietGoServiceFee).toString() : null,
  }
}

export function confirmedFeeDisplay(shipment: ShipmentDetail, fees?: GhnOrderFees) {
  const totalFee = feeAmount(shipment.confirmedTotalFee) ?? feeAmount(fees?.totalFee)
  const shippingFee = feeAmount(shipment.confirmedShippingFee) ?? feeAmount(fees?.shippingFee)
  return {
    shippingFee: shippingFee === totalFee ? null : shippingFee,
    totalFee,
    breakdown: fees?.breakdown,
    vietGoFee: vietGoServiceFee.toString(),
    confirmedTotal: totalFee === null ? null : (BigInt(totalFee) + vietGoServiceFee).toString(),
  }
}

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
