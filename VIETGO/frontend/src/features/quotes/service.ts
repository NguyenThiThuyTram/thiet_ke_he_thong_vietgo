import { env } from '@/config/env'
import { apiClient } from '@/services/api-client'
import { quoteInputSchema, quoteResultSchema, type QuoteInput, type QuoteResult } from './schema'

// Explicit preview fixture only. Never used when API mode fails.
const demoQuotes = new Map<string, QuoteResult>()
export async function createQuote(input: QuoteInput): Promise<QuoteResult> {
  const payload = quoteInputSchema.parse(input)
  if (env.apiMode === 'api') return quoteResultSchema.parse(await apiClient.request<unknown>('/quotes', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), timeoutMs: 25000,
  }))
  const now = new Date()
  const result: QuoteResult = { id: `-${Date.now()}`, createdAt: now.toISOString(),
    attempts: [{ carrier: 'GHN', status: 'SUCCESS', errorCode: null, isMock: true }, { carrier: 'GHTK', status: 'NO_SERVICE', errorCode: null, isMock: true }],
    rates: [{ id: `-${Date.now()}`, carrier: 'GHN', serviceCode: 'DEMO', serviceName: 'Dịch vụ minh họa', shippingFee: '30000',
      surchargeFee: null, serviceFee: null, totalFee: '30000', feeDataStatus: 'PARTIAL', etaMinDays: null, etaMaxDays: null,
      etaExpectedAt: null, isAvailable: true, quotedAt: now.toISOString(), expiresAt: new Date(now.getTime() + 900000).toISOString() }] }
  demoQuotes.set(result.id, structuredClone(result))
  return result
}
export async function getQuote(id: string): Promise<QuoteResult> {
  if (env.apiMode === 'api') return quoteResultSchema.parse(await apiClient.request<unknown>(`/quotes/${encodeURIComponent(id)}`))
  const result = demoQuotes.get(id)
  if (!result) throw new Error('Không tìm thấy báo giá Demo trong phiên này')
  return structuredClone(result)
}
