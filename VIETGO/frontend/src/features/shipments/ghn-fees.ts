import { z } from 'zod'

export const ghnFeeLabels = {
  insurance: 'Phí khai giá GHN',
  cod_fee: 'Phí thu hộ GHN',
  station_pu: 'Phí gửi tại bưu cục',
  station_do: 'Phí nhận tại bưu cục',
  return: 'Phí hoàn hàng',
  r2s: 'Phí giao lại',
  return_again: 'Phí hoàn hàng lần nữa',
  document_return: 'Phí hoàn chứng từ',
  double_check: 'Phí đồng kiểm khi lấy hàng',
  double_check_deliver: 'Phí đồng kiểm khi giao hàng',
  pick_remote_areas_fee: 'Phí lấy hàng vùng xa',
  deliver_remote_areas_fee: 'Phí giao hàng vùng xa',
  pick_remote_areas_fee_return: 'Phí lấy hàng hoàn vùng xa',
  deliver_remote_areas_fee_return: 'Phí giao hàng hoàn vùng xa',
  cod_failed_fee: 'Phí thu tiền khi giao thất bại',
  change_to_address_fee: 'Phí đổi địa chỉ giao',
  change_return_address_fee: 'Phí đổi địa chỉ hoàn',
} as const

const money = z.string().regex(/^\d+$/)
const feeKeys = Object.keys(ghnFeeLabels) as (keyof typeof ghnFeeLabels)[]
export const ghnFeeBreakdownSchema = z.partialRecord(z.enum(feeKeys), money)
export const ghnOrderFeesSchema = z.object({
  shippingFee: money.nullable(),
  totalFee: money.nullable(),
  breakdown: ghnFeeBreakdownSchema.optional(),
})

export type GhnFeeBreakdown = z.infer<typeof ghnFeeBreakdownSchema>
export type GhnOrderFees = z.infer<typeof ghnOrderFeesSchema>
