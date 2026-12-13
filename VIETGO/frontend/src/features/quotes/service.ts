import { apiClient } from '@/services/api-client'
import { quoteInputSchema, quoteResultSchema, type QuoteInput, type QuoteResult } from './schema'

export async function createQuote(input: QuoteInput): Promise<QuoteResult> {
  const payload = quoteInputSchema.parse(input)
  return quoteResultSchema.parse(await apiClient.request<unknown>('/quotes', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), timeoutMs: 25000,
  }))
}
export async function getQuote(id: string): Promise<QuoteResult> {
  return quoteResultSchema.parse(await apiClient.request<unknown>(`/quotes/${encodeURIComponent(id)}`))
}
