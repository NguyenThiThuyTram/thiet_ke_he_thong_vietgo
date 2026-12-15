import type { QuoteInput, QuoteResult, Rate } from './schema'

export const carrierStatusLabels: Record<QuoteResult['attempts'][number]['status'], string> = {
  PENDING: 'Đang lấy báo giá', SUCCESS: 'Đã có báo giá', NO_SERVICE: 'Hãng chưa phục vụ tuyến này.',
  FAILED: 'Chưa lấy được giá. Vui lòng thử lại.', TIMEOUT: 'Hãng phản hồi chậm. Vui lòng thử lại.', INVALID_RESPONSE: 'Chưa lấy được giá. Vui lòng thử lại.',
}
export const feeStatusLabels: Record<Rate['feeDataStatus'], string> = {
  COMPLETE: 'Đầy đủ', PARTIAL: 'Chưa đầy đủ', UNAVAILABLE: 'Chưa có dữ liệu',
}
export function attemptMessage(attempt: QuoteResult['attempts'][number] | undefined) {
  if (!attempt) return 'Chưa lấy báo giá'
  switch (attempt.errorCode) {
    case 'CARRIER_MAPPING_MISSING': return 'Chưa lấy được giá cho địa chỉ này.'
    case 'CARRIER_CONFIG_ERROR': return 'Dịch vụ tạm thời chưa khả dụng.'
    case 'CARRIER_TIMEOUT': return 'Hãng phản hồi chậm. Vui lòng thử lại.'
    case 'CARRIER_UNSUPPORTED_PARCEL': return 'Dịch vụ chưa hỗ trợ kiện hàng này.'
    case 'INVALID_ADDRESS': return 'Vui lòng kiểm tra lại địa chỉ.'
    default: return carrierStatusLabels[attempt.status]
  }
}
// GHN published divisor5000cm³/kg. Match integer-cm rounding in its request.
// An estimate for explanation only: never changes the carrier's quoted fee.
export function ghnEstimatedChargeableGrams(parcel: QuoteInput['parcel']) {
  const sizes = [parcel.lengthCm, parcel.widthCm, parcel.heightCm]
  if (!Number.isFinite(parcel.weightGrams) || parcel.weightGrams <= 0 || parcel.weightGrams >= 20000
    || sizes.some(value => value == null || !Number.isFinite(value) || value <= 0)) return null
  const volume = sizes.reduce<number>((total, value) => total * Math.ceil(value!), 1) / 5
  return Number.isFinite(volume) ? Math.max(parcel.weightGrams, volume) : null
}
