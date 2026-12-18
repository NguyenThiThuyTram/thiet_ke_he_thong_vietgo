import { z } from 'zod'
import { ghnFeeBreakdownSchema } from '@/features/shipments/ghn-fees'

const text = (max?: number) => {
  const value = z.string().min(1, 'Vui lòng nhập thông tin').regex(/\S/u, 'Vui lòng nhập nội dung, không chỉ khoảng trắng')
  return max ? value.max(max) : value
}
const money = z.string().regex(/^[0-9]+$/, 'Nhập số nguyên VND').refine(v => /^[0-9]+$/.test(v) && BigInt(v) <= 9223372036854775807n, 'Vượt giới hạn VND')
const id = z.string().regex(/^-?[0-9]+$/).refine(v => /^-?[0-9]+$/.test(v) && BigInt(v) >= -9223372036854775808n && BigInt(v) <= 9223372036854775807n)
const contact = z.object({ name: text(100), phone: z.string().regex(/^(?:0|\+84)[35789][0-9]{8}$/, 'Nhập số di động Việt Nam 10 số hoặc +84, không có khoảng trắng'), address: text(), provinceCode: text(40), wardCode: text(40) }).strict()
export const quoteInputSchema = z.object({
  sender: contact, receiver: contact,
  parcel: z.object({
    description: z.string().nullable().optional(), weightGrams: z.number().int().min(1).max(2147483647),
    lengthCm: z.number().positive().max(999999.99).multipleOf(0.01).nullable().optional(),
    widthCm: z.number().positive().max(999999.99).multipleOf(0.01).nullable().optional(),
    heightCm: z.number().positive().max(999999.99).multipleOf(0.01).nullable().optional(),
    declaredValue: money.nullable().optional(),
    items: z.array(z.object({ name: text(255), quantity: z.number().int().min(1).max(2147483647), price: money.nullable().optional(), code: z.string().max(100).nullable().optional() }).strict()).optional(),
  }).strict(),
  payer: z.enum(['SHOP', 'RECEIVER']), codAmount: money, occurrenceId: id.optional(),
}).strict()
export type QuoteInput = z.infer<typeof quoteInputSchema>
export const rateSchema = z.object({
  id, carrier: z.enum(['GHN', 'GHTK']), serviceCode: z.string(), serviceName: z.string(),
  shippingFee: money.nullable(), surchargeFee: money.nullable(), serviceFee: money.nullable(), totalFee: money.nullable(),
  ghnFeeBreakdown: ghnFeeBreakdownSchema.optional(),
  feeDataStatus: z.enum(['COMPLETE', 'PARTIAL', 'UNAVAILABLE']),
  etaMinDays: z.number().int().nonnegative().nullable(), etaMaxDays: z.number().int().nonnegative().nullable(),
  etaExpectedAt: z.iso.datetime({ offset: true }).nullable(), isAvailable: z.boolean(),
  quotedAt: z.iso.datetime({ offset: true }), expiresAt: z.iso.datetime({ offset: true }).nullable(),
})
export const quoteResultSchema = z.object({ id, createdAt: z.iso.datetime({ offset: true }),
  attempts: z.array(z.object({ carrier: z.enum(['GHN', 'GHTK']), status: z.enum(['PENDING', 'SUCCESS', 'NO_SERVICE', 'FAILED', 'TIMEOUT', 'INVALID_RESPONSE']), errorCode: z.string().nullable(), isMock: z.boolean() })),
  rates: z.array(rateSchema),
})
export type QuoteResult = z.infer<typeof quoteResultSchema>
export type Rate = z.infer<typeof rateSchema>
export type BookingSelection = { quoteId: string; rateId: string; rate: Rate; input: QuoteInput; isMock: boolean; result: QuoteResult }
export function rateDeadline(rate: Rate) {
  return Math.min(Date.parse(rate.expiresAt ?? rate.quotedAt) + (rate.expiresAt === null ? 900000 : 0), Date.parse(rate.quotedAt) + 900000)
}
export function canSelect(rate: Rate, now = Date.now()) {
  const expires = rateDeadline(rate)
  return rate.isAvailable && rate.totalFee !== null && Number.isFinite(expires) && expires > now
}
export function formatMoney(value: string | null) { return value === null ? 'Chưa có dữ liệu' : `${new Intl.NumberFormat('vi-VN').format(BigInt(value))} đ` }
export function inputFingerprint(value: unknown): string {
  const canonical = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.length ? value.map(canonical) : undefined
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).filter(([, item]) => item != null)
        .sort(([first], [second]) => first.localeCompare(second)).map(([key, item]) => [key, canonical(item)]))
    }
    return value
  }
  return JSON.stringify(canonical(value))
}
