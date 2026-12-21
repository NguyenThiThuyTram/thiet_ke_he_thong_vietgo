import { z } from 'zod'
import type { GhnOrderFees } from './ghn-fees'
import type { CarrierCode, Money, Payer, Rate, ShipmentDetail } from './shipment.types'

export const missing = 'Chưa có dữ liệu'
export const unknownBookingTitle = 'Đang xác minh kết quả tạo vận đơn'
export const unknownBookingMessage = 'VietGo chưa xác định được kết quả tạo vận đơn từ hãng vận chuyển. Vui lòng kiểm tra lại trạng thái yêu cầu và không tạo lại đơn để tránh phát sinh vận đơn trùng.'

const ghnBookingReasons = new Map([
  ['PHONE_INVALID', 'GHN báo số điện thoại người gửi hoặc người nhận sai định dạng.'],
  ['USER_ERR_COMMON', 'GHN báo dữ liệu yêu cầu không hợp lệ.'],
  ['CLIENT_NOT_OWNER_OF_SHOP', 'GHN báo tài khoản kết nối không có quyền với cửa hàng.'],
  ['CLIENT_NOT_BELONG_OF_SHOP', 'GHN báo tài khoản kết nối không thuộc cửa hàng.'],
  ['ROUTE_NOT_FOUND_SERVICE', 'GHN không hỗ trợ dịch vụ trên tuyến đã chọn.'],
  ['SERVICE_NOT_FOUND_CONFIG_FEE', 'GHN chưa có cấu hình cước cho dịch vụ trên tuyến đã chọn.'],
  ['SERVER_ERROR_COMMON', 'GHN báo lỗi hệ thống khi xử lý yêu cầu.'],
  ['WARD_IS_INVALID', 'GHN báo phường/xã trong địa chỉ gửi hàng không hợp lệ.'],
  ['RECEIVER_WARD_BLOCKED', 'GHN báo chưa hỗ trợ giao hàng tới phường/xã người nhận.'],
  ['DUPLICATE_ORDER', 'GHN báo mã yêu cầu có thể đã được sử dụng. Cần đối chiếu vận đơn với hãng.'],
  ['ORDER_NOT_FOUND', 'GHN báo không tìm thấy đơn hàng. Cần xác minh kết quả tạo đơn.'],
])

const vietgoBookingReasons = new Map([
  ['INTERNAL_ERROR', 'VietGo gặp lỗi khi xử lý yêu cầu. Cần kiểm tra vận đơn trước khi gửi lại.'],
  ['BOOKING_INTERNAL_ERROR', 'VietGo gặp lỗi khi xử lý kết quả tạo vận đơn.'],
  ['BOOKING_PERSISTENCE_UNCERTAIN', 'VietGo chưa xác nhận đã lưu được kết quả từ hãng.'],
  ['BOOKING_INTERRUPTED', 'Tiến trình tạo vận đơn tại VietGo bị gián đoạn.'],
  ['CARRIER_CONFIG_ERROR', 'VietGo chưa thiết lập được kết nối tạo vận đơn với hãng.'],
  ['CARRIER_UNAVAILABLE', 'Kết nối tạo vận đơn tại VietGo tạm thời chưa khả dụng.'],
  ['BOOKING_MAPPING_ERROR', 'VietGo chưa ánh xạ được địa chỉ hoặc dịch vụ cho hãng.'],
  ['BOOKING_INVALID_INPUT', 'Dữ liệu gửi hàng chưa đáp ứng điều kiện tạo đơn của hãng.'],
])

const carrierBookingReasons = new Map([
  ['CARRIER_TIMEOUT', 'Kết nối với hãng hết thời gian chờ phản hồi.'],
  ['CARRIER_NETWORK_ERROR', 'Kết nối với hãng bị gián đoạn trong lúc gửi yêu cầu.'],
  ['BOOKING_UNCONFIRMED_RESPONSE', 'Phản hồi của hãng chưa đủ thông tin để xác nhận kết quả.'],
  ['BOOKING_INVALID_RESPONSE', 'Phản hồi của hãng sai định dạng hoặc thiếu mã vận đơn.'],
  ['BOOKING_LOOKUP_NOT_FOUND', 'Hãng chưa tìm thấy đơn theo mã đối chiếu.'],
  ['CARRIER_ERROR', 'Hãng báo lỗi khi xử lý yêu cầu.'],
])

export function bookingIssue(carrier: CarrierCode, code: string | null | undefined) {
  if (!code) return
  const internal = vietgoBookingReasons.get(code)
  if (internal) return { code, source: 'VietGo', reason: internal }
  if (carrier === 'GHN') {
    const known = ghnBookingReasons.get(code)
    if (known) return { code, source: 'API GHN', reason: known }
    if (/^GHN_HTTP_[45]\d{2}$/.test(code)) {
      return { code, source: 'API GHN', reason: 'GHN trả về lỗi HTTP khi xử lý yêu cầu.' }
    }
  }
  const reason = carrierBookingReasons.get(code)
  if (reason) {
    const source = code === 'CARRIER_TIMEOUT' || code === 'CARRIER_NETWORK_ERROR' ? `Kết nối với ${carrier}` : `API ${carrier}`
    return { code, source, reason }
  }
  if (code === 'BOOKING_UNKNOWN') return { code, source: 'Chưa xác định', reason: 'VietGo chưa nhận được kết quả có thể xác minh.' }
}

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

const ghnEtaDateTime = z.iso.datetime({ offset: true })

export function formatEta(rate: Rate, confirmedEtaExpectedAt?: string | null) {
  if (rate.carrier === 'GHN') {
    for (const value of [confirmedEtaExpectedAt, rate.etaExpectedAt]) {
      if (typeof value === 'string' && ghnEtaDateTime.safeParse(value).success && Date.parse(value) > 0) return formatTime(value)
    }
    return 'GHN chưa cung cấp thời gian giao dự kiến'
  }
  if (rate.etaExpectedAt) return formatTime(rate.etaExpectedAt)
  if (rate.etaMinDays != null && rate.etaMaxDays != null) {
    return `${rate.etaMinDays === rate.etaMaxDays ? rate.etaMinDays : `${rate.etaMinDays}–${rate.etaMaxDays}`} ngày`
  }
  if (rate.etaMinDays != null) return `Từ ${rate.etaMinDays} ngày`
  if (rate.etaMaxDays != null) return `Tối đa ${rate.etaMaxDays} ngày`
  return missing
}

export function formatDeliveryEstimate(rate: Rate, createdAt: string) {
  const date = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' })
  if (rate.etaExpectedAt && Number.isFinite(Date.parse(rate.etaExpectedAt))) return date.format(new Date(rate.etaExpectedAt))
  const start = Date.parse(createdAt)
  if (!Number.isFinite(start)) return missing
  const valid = (days: number | null) => days !== null && Number.isInteger(days) && days >= 0 && days < 365
  const day = (days: number) => date.format(new Date(start + days * 86_400_000))
  if (valid(rate.etaMinDays) && valid(rate.etaMaxDays) && rate.etaMinDays! <= rate.etaMaxDays!) {
    return rate.etaMinDays === rate.etaMaxDays ? day(rate.etaMinDays!) : `${day(rate.etaMinDays!)} – ${day(rate.etaMaxDays!)}`
  }
  if (valid(rate.etaMinDays)) return `Từ ${day(rate.etaMinDays!)}`
  if (valid(rate.etaMaxDays)) return `Đến ${day(rate.etaMaxDays!)}`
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
