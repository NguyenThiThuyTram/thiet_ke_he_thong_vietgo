import { afterEach, expect, it, vi } from 'vitest'
import { apiClient } from '@/services/api-client'
import { createQuote, getQuote } from './service'
import type { QuoteInput } from './schema'

const input: QuoteInput = { sender: { name: 'A', phone: '0900000001', address: 'A', provinceCode: '79', wardCode: '26734' },
  receiver: { name: 'B', phone: '0900000002', address: 'B', provinceCode: '01', wardCode: '00001' }, parcel: { weightGrams: 500 }, payer: 'SHOP', codAmount: '0' }
afterEach(() => { vi.restoreAllMocks() })
it('uses API path, exact JSON payload and timeout above carrier limit', async () => {
  const quote = { id: '21', createdAt: new Date().toISOString(), rates: [], attempts: [] }
  const request = vi.spyOn(apiClient, 'request').mockResolvedValue(quote)
  expect(await createQuote(input)).toEqual(quote)
  expect(request).toHaveBeenCalledWith('/quotes', expect.objectContaining({ method: 'POST', timeoutMs: 25000, body: JSON.stringify(input) }))
  await getQuote('21'); expect(request).toHaveBeenLastCalledWith('/quotes/21')
})
it('API errors never fall back to mock', async () => {
  vi.spyOn(apiClient, 'request').mockRejectedValue(new Error('offline'))
  await expect(createQuote(input)).rejects.toThrow('offline')
})
it('rejects malformed API response at runtime', async () => {
  vi.spyOn(apiClient, 'request').mockResolvedValue({ id: 21 })
  await expect(createQuote(input)).rejects.toThrow()
})
